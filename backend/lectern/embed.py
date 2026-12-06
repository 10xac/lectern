"""Embeddings, cache and Reciprocal Rank Fusion (adapted from ``tenx_simulator/src/swan/ask/embed.py``).

Provides:
* ``FakeEmbedder``: deterministic, offline 1024-dim signed stem + bigram CRC32 hashing (L2-normalised).
* ``HttpEmbedder``: OpenRouter / OpenAI-compatible ``/embeddings`` client with safe offline fallback.
* ``CachedEmbedder``: persists ``(model, content_sha256) -> vector`` in ``embedding_cache`` so
  re-indexing unchanged units costs zero API calls.
* ``rrf_fuse`` & ``cosine_sim``: Reciprocal Rank Fusion across lexical (BM25 / ``tsvector``) and
  semantic (``pgvector`` HNSW / cosine) candidate lists.
"""

from __future__ import annotations

import hashlib
import itertools
import json
import math
import os
import re
import zlib
from collections.abc import Mapping, Sequence
from typing import Any, Protocol

import httpx

from lectern.store import Store

DIMS = 1024
DEFAULT_EMBED_MODEL = "qwen/qwen3-embedding-8b"
OPENROUTER_EMBED_URL = "https://openrouter.ai/api/v1/embeddings"
OPENAI_EMBED_URL = "https://api.openai.com/v1/embeddings"
_TOKEN = re.compile(r"[a-z0-9]+")

CACHE_SCHEMA = """
CREATE TABLE IF NOT EXISTS embedding_cache (
  model TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  dims INTEGER NOT NULL,
  vec_json TEXT NOT NULL,
  PRIMARY KEY (model, sha256)
);
"""


class Embedder(Protocol):
    @property
    def model(self) -> str: ...

    @property
    def dims(self) -> int: ...

    def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


def normalise(vec: Sequence[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vec))
    return [round(x / norm, 6) for x in vec] if norm > 0 else [0.0 for _ in vec]


def cosine_sim(a: Sequence[float], b: Sequence[float]) -> float:
    if not a or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b, strict=False))


def vector_literal(vec: Sequence[float]) -> str:
    """Format a vector as a ``pgvector`` literal ``'[0.1,0.2,...]'``."""
    return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"


def _stem(word: str) -> str:
    for suffix in ("ings", "ing", "ies", "es", "ed", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)] + ("y" if suffix == "ies" else "")
    return word


class FakeEmbedder:
    """Deterministic, offline feature-hashing embedder (ported from ``swan.ask.embed.FakeEmbedder``)."""

    def __init__(self, *, dims: int = DIMS, synonyms: Mapping[str, str] | None = None) -> None:
        self._dims = dims
        self._synonyms = dict(synonyms or {})

    @property
    def model(self) -> str:
        return f"fake/hash-{self._dims}"

    @property
    def dims(self) -> int:
        return self._dims

    def _one(self, text: str) -> list[float]:
        stems = [_stem(w) for w in _TOKEN.findall(text.lower())]
        stems = [self._synonyms.get(s, s) for s in stems if len(s) >= 2]
        vec = [0.0] * self._dims
        feats = stems + [f"{a}_{b}" for a, b in itertools.pairwise(stems)]
        for feat in feats:
            h = zlib.crc32(feat.encode("utf-8"))
            sign = 1.0 if h & 0x8000_0000 else -1.0
            vec[h % self._dims] += sign * (1.0 if "_" not in feat else 0.5)
        return normalise(vec)

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]


class HttpEmbedder:
    """OpenRouter / OpenAI-compatible ``/embeddings`` client with safe deterministic fallback."""

    def __init__(
        self,
        api_key: str,
        *,
        url: str = OPENROUTER_EMBED_URL,
        model: str = DEFAULT_EMBED_MODEL,
        dims: int = DIMS,
    ) -> None:
        self._key = api_key
        self._url = url
        self._model = model
        self._dims = dims
        self._fallback = FakeEmbedder(dims=dims)

    @property
    def model(self) -> str:
        return self._model

    @property
    def dims(self) -> int:
        return self._dims

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        clipped = [t[:16_000] or " " for t in texts]
        payload: dict[str, Any] = {"model": self._model, "input": clipped, "dimensions": self._dims}
        try:
            resp = httpx.post(
                self._url,
                headers={"Authorization": f"Bearer {self._key}", "Content-Type": "application/json"},
                json=payload,
                timeout=12.0,
            )
            resp.raise_for_status()
            rows = sorted(resp.json().get("data", []), key=lambda r: int(r.get("index", 0)))
            vecs = [normalise([float(x) for x in r["embedding"][: self._dims]]) for r in rows]
            if len(vecs) == len(texts) and all(len(v) == self._dims for v in vecs):
                return vecs
        except Exception:
            pass
        return self._fallback.embed(texts)


class CachedEmbedder:
    """Database-cached wrapper around any ``Embedder``."""

    def __init__(self, store: Store, inner: Embedder) -> None:
        self._store = store
        self._inner = inner
        with store.tx() as db:
            db.executescript(CACHE_SCHEMA)

    @property
    def model(self) -> str:
        return self._inner.model

    @property
    def dims(self) -> int:
        return self._inner.dims

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []
        hashes = [hashlib.sha256(t.encode("utf-8")).hexdigest() for t in texts]
        found: dict[str, list[float]] = {}
        with self._store.tx() as db:
            for sha in set(hashes):
                row = db.execute(
                    "SELECT vec_json FROM embedding_cache WHERE model = ? AND sha256 = ?",
                    (self.model, sha),
                ).fetchone()
                if row is not None:
                    found[sha] = json.loads(row["vec_json"])
        missing_shas = [sha for sha in dict.fromkeys(hashes) if sha not in found]
        if missing_shas:
            by_sha = {hashes[i]: texts[i] for i in range(len(texts))}
            computed = self._inner.embed([by_sha[s] for s in missing_shas])
            with self._store.tx() as db:
                for sha, vec in zip(missing_shas, computed, strict=False):
                    found[sha] = vec
                    db.execute(
                        "INSERT INTO embedding_cache (model, sha256, dims, vec_json)"
                        " VALUES (?, ?, ?, ?) ON CONFLICT (model, sha256) DO NOTHING",
                        (self.model, sha, self.dims, json.dumps(vec)),
                    )
        return [found[h] for h in hashes]


def embedder_from_env(store: Store) -> CachedEmbedder:
    """Resolve an active embedder from environment/settings, falling back to ``FakeEmbedder``."""
    model = os.environ.get("LECTERN_EMBED_MODEL", "").strip()
    or_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if or_key and os.environ.get("LECTERN_LIVE_EMBED", "").strip() in ("1", "true", "yes"):
        return CachedEmbedder(store, HttpEmbedder(or_key, model=model or DEFAULT_EMBED_MODEL))
    return CachedEmbedder(store, FakeEmbedder(dims=DIMS))


def rrf_fuse(rankings: Sequence[Sequence[Any]], *, k: int = 60) -> list[tuple[Any, float]]:
    """Reciprocal Rank Fusion (``1 / (k + rank)``) across multiple ranked identifier lists."""
    scores: dict[Any, float] = {}
    for items in rankings:
        for rank, key in enumerate(items, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda kv: (-kv[1], str(kv[0])))
