"""Catalog index and hybrid RRF unit search (paired with ``CatalogMutationsMixin``)."""

from __future__ import annotations

import json
import time
from collections.abc import Sequence
from typing import Any

from lectern.catalog.detect_formats import (
    detect_unit_formats,
    extract_legacy_geodesic,
    geodesic_of,
    infer_deck_taxonomy,
)
from lectern.catalog.mutations import CatalogMutationsMixin
from lectern.catalog.schema import CATALOG_SCHEMA, SORT_CLAUSES
from lectern.embed import CachedEmbedder, cosine_sim, embedder_from_env, rrf_fuse, vector_literal
from lectern.models import Slide
from lectern.search import bm25
from lectern.store import Store, dumps


class CatalogService(CatalogMutationsMixin):
    """Indexes decks & units and executes hybrid RRF search, bulk actions, reanalysis & history."""

    def __init__(self, store: Store, embedder: CachedEmbedder | None = None) -> None:
        self.store = store
        self.embedder = embedder or embedder_from_env(store)
        self._boot_indexed = False
        with store.tx() as db:
            db.executescript(CATALOG_SCHEMA)
            if store.is_postgres and store.has_pgvector:
                have = {r["name"] for r in db.execute("PRAGMA table_info(unit_index)")}
                if "embedding_vec" not in have:
                    db.execute("ALTER TABLE unit_index ADD COLUMN embedding_vec vector(1024)")
                    db.execute(
                        "CREATE INDEX IF NOT EXISTS idx_unit_index_hnsw"
                        " ON unit_index USING hnsw (embedding_vec vector_cosine_ops)"
                    )

    def ensure_all_indexed(self, *, once: bool = False) -> None:
        """Index any deck missing from ``deck_catalog`` and clean legacy title prefixes."""
        if once and self._boot_indexed:
            return
        self._boot_indexed = True
        with self.store.tx() as db:
            missing = [
                int(r["id"])
                for r in db.execute(
                    "SELECT d.id FROM decks d LEFT JOIN deck_catalog c ON c.deck_id = d.id"
                    " WHERE c.deck_id IS NULL ORDER BY d.id"
                )
            ]
            legacy = [
                int(r["deck_id"])
                for r in db.execute("SELECT DISTINCT deck_id FROM slides WHERE title LIKE '[%'")
            ]
        for did in dict.fromkeys([*missing, *legacy]):
            self.sync_deck(did)

    def _verdicts_for(self, deck_id: int) -> list[dict[str, Any]]:
        with self.store.tx() as db:
            have = {r["name"] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if "ledger_events" not in have:
                return []
            rows = db.execute(
                "SELECT data FROM ledger_events WHERE deck_id = ? ORDER BY seq", (deck_id,)
            ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            ev = json.loads(r["data"])
            if ev.get("payload_type") == "verdict":
                meta = ev.get("meta") if isinstance(ev.get("meta"), dict) else {}
                out.append({"verdict": meta.get("verdict", ""), "slide_ids": ev.get("slide_ids", [])})
        return out

    def _clean_legacy_slides(self, deck_id: int, slides: Sequence[Slide]) -> list[Slide] | None:
        cleaned: list[Slide] = []
        upgraded = False
        for s in slides:
            clean_t, next_spec, chg = extract_legacy_geodesic(s.title, s.spec)
            if chg:
                upgraded = True
                cleaned.append(s.model_copy(update={"title": clean_t, "spec": next_spec}))
            else:
                cleaned.append(s)
        if not upgraded:
            return None
        with self.store.tx() as db:
            for s in cleaned:
                db.execute(
                    "UPDATE slides SET title = ?, spec = ? WHERE deck_id = ? AND n = ?",
                    (s.title, dumps(s.spec), deck_id, s.n),
                )
        return cleaned

    def sync_deck(self, deck_id: int, *, touch_updated: bool = False) -> dict[str, Any] | None:
        """Re-index one deck's formats, geodesic readiness, mastery rollup and unit embeddings."""
        deck = self.store.get_deck(deck_id)
        if deck is None:
            return None
        if cleaned := self._clean_legacy_slides(deck_id, deck.slides):
            deck = deck.model_copy(update={"slides": cleaned})

        verdicts = self._verdicts_for(deck_id)
        assimilated_refs = {
            ref
            for v in verdicts
            if str(v.get("verdict") or "").startswith("assimilat")
            for ref in (v.get("slide_ids") or [])
        }
        all_formats: set[str] = set()
        r_counts = {"RED": 0, "AMBER": 0, "BLUE": 0, "GREEN": 0}
        mastered_units = 0
        unit_texts = [f"{s.title}\n{s.body[:1600]}\n{s.notes[:600]}".strip() or s.title for s in deck.slides]
        vecs = self.embedder.embed(unit_texts) if unit_texts else []

        unit_rows: list[tuple[Any, ...]] = []
        for s, txt, vec in zip(deck.slides, unit_texts, vecs, strict=False):
            fmts = detect_unit_formats(s)
            all_formats.update(fmts)
            readiness, score = geodesic_of(s)
            if readiness in r_counts:
                r_counts[readiness] += 1
            if readiness == "GREEN" or deck.slide_ref(s) in assimilated_refs:
                mastered_units += 1
            unit_rows.append(
                (
                    deck_id,
                    s.n,
                    s.kind,
                    s.title,
                    txt[:4000],
                    json.dumps(fmts),
                    readiness,
                    score,
                    self.embedder.model,
                    json.dumps(vec),
                )
            )

        total_u = len(deck.slides)
        mastery_pct = round((mastered_units / total_u) * 100.0, 1) if total_u else 0.0
        formats_sorted = sorted(all_formats)
        auto_tax = infer_deck_taxonomy(deck, formats_sorted, verdicts)
        self._persist_sync(deck_id, unit_rows, auto_tax, formats_sorted, r_counts, mastery_pct, touch_updated)
        return self.get_item(deck_id)

    def _persist_sync(
        self,
        deck_id: int,
        unit_rows: list[tuple[Any, ...]],
        auto_tax: dict[str, Any],
        formats_sorted: list[str],
        r_counts: dict[str, int],
        mastery_pct: float,
        touch_updated: bool,
    ) -> None:
        now = time.time()
        total_u = len(unit_rows)
        with self.store.tx() as db:
            existing = db.execute("SELECT * FROM deck_catalog WHERE deck_id = ?", (deck_id,)).fetchone()
            db.execute("DELETE FROM unit_index WHERE deck_id = ?", (deck_id,))
            db.executemany(
                "INSERT INTO unit_index (deck_id, slide_n, kind, title, search_text,"
                " formats_json, readiness, scrutiny_score, embed_model, vec_json)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                unit_rows,
            )
            if self.store.is_postgres and self.store.has_pgvector:
                for row in unit_rows:
                    db.execute(
                        "UPDATE unit_index SET embedding_vec = CAST(? AS vector(1024))"
                        " WHERE deck_id = ? AND slide_n = ?",
                        (vector_literal(json.loads(row[9])), deck_id, row[1]),
                    )
            if existing is None:
                db.execute(
                    "INSERT INTO deck_catalog (deck_id, category, topics_json, summary, formats_json,"
                    " readiness_json, mastery_pct, slide_count, created_at, updated_at)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        deck_id,
                        auto_tax["category"],
                        json.dumps(auto_tax["topics"]),
                        auto_tax["summary"],
                        json.dumps(formats_sorted),
                        json.dumps(r_counts),
                        mastery_pct,
                        total_u,
                        now,
                        now,
                    ),
                )
            else:
                locked = bool(existing["category_locked"])
                cat = str(existing["category"]) if locked else auto_tax["category"]
                topics = str(existing["topics_json"]) if locked else json.dumps(auto_tax["topics"])
                summ = str(existing["summary"]) if locked and existing["summary"] else auto_tax["summary"]
                upd = now if touch_updated else float(existing["updated_at"])
                db.execute(
                    "UPDATE deck_catalog SET category = ?, topics_json = ?, summary = ?,"
                    " formats_json = ?, readiness_json = ?, mastery_pct = ?, slide_count = ?,"
                    " updated_at = ? WHERE deck_id = ?",
                    (
                        cat,
                        topics,
                        summ,
                        json.dumps(formats_sorted),
                        json.dumps(r_counts),
                        mastery_pct,
                        total_u,
                        upd,
                        deck_id,
                    ),
                )

    @staticmethod
    def _row_to_item(r: Any) -> dict[str, Any]:
        return {
            "id": int(r["id"]),
            "title": str(r["title"]),
            "source": str(r["source"]),
            "folder": r["folder"],
            "visibility": str(r["visibility"] or "private"),
            "category": str(r["category"]),
            "topics": json.loads(r["topics_json"] or "[]"),
            "summary": str(r["summary"] or ""),
            "pinned": bool(r["pinned"]),
            "lifecycle": str(r["lifecycle"] or "active"),
            "formats": json.loads(r["formats_json"] or "[]"),
            "readiness": json.loads(r["readiness_json"] or "{}"),
            "mastery_pct": float(r["mastery_pct"] or 0.0),
            "slide_count": int(r["slide_count"] or 0),
            "view_count": int(r["view_count"] or 0),
            "study_seconds": round(float(r["study_seconds"] or 0.0), 1),
            "edit_count": int(r["edit_count"] or 0),
            "created_at": float(r["created_at"] or 0.0),
            "updated_at": float(r["updated_at"] or 0.0),
            "last_viewed_at": float(r["last_viewed_at"]) if r["last_viewed_at"] is not None else None,
            "reanalyzed_at": float(r["reanalyzed_at"]) if r["reanalyzed_at"] is not None else None,
        }

    def get_item(self, deck_id: int) -> dict[str, Any] | None:
        with self.store.tx() as db:
            row = db.execute(
                "SELECT d.id, d.title, d.source, d.folder, d.visibility, c.*"
                " FROM decks d JOIN deck_catalog c ON c.deck_id = d.id WHERE d.id = ?",
                (deck_id,),
            ).fetchone()
        return self._row_to_item(row) if row else None

    def query_catalog(
        self,
        *,
        q: str = "",
        category: str = "",
        topic: str = "",
        format_tag: str = "",
        source: str = "",
        readiness: str = "",
        lifecycle: str = "active",
        pinned_only: bool = False,
        sort: str = "recent",
        page: int = 1,
        page_size: int = 24,
        public_only: bool = False,
    ) -> dict[str, Any]:
        """Filtered, sorted, paginated deck catalog + facet counts."""
        self.ensure_all_indexed(once=True)
        order_by = SORT_CLAUSES.get(sort, SORT_CLAUSES["recent"])
        with self.store.tx() as db:
            rows = db.execute(
                f"SELECT d.id, d.title, d.source, d.folder, d.visibility, c.*"
                f" FROM decks d JOIN deck_catalog c ON c.deck_id = d.id"
                f" ORDER BY c.pinned DESC, {order_by}"
            ).fetchall()

        all_items = [self._row_to_item(r) for r in rows]
        if public_only:
            all_items = [it for it in all_items if it["visibility"] != "private"]

        lc_counts = {"active": 0, "archived": 0, "trashed": 0, "pinned": 0}
        for it in all_items:
            lc = it["lifecycle"]
            if lc in lc_counts:
                lc_counts[lc] += 1
            if it["pinned"] and lc != "trashed":
                lc_counts["pinned"] += 1

        lc_norm = (lifecycle or "active").lower()
        scoped = [
            it
            for it in all_items
            if (lc_norm == "all" and it["lifecycle"] != "trashed") or it["lifecycle"] == lc_norm
        ]
        if pinned_only:
            scoped = [it for it in scoped if it["pinned"]]

        facets = self._compute_facets(scoped, lc_counts)
        q_norm = q.strip().lower()
        filtered = [
            it
            for it in scoped
            if (not category or it["category"] == category)
            and (not topic or topic.lower() in [t.lower() for t in it["topics"]])
            and (not format_tag or format_tag in it["formats"])
            and (not source or it["source"] == source)
            and (not readiness or int((it["readiness"] or {}).get(readiness.upper(), 0)) > 0)
            and (
                not q_norm
                or q_norm
                in f"{it['title']} {it['category']} {' '.join(it['topics'])} {it['summary']}".lower()
            )
        ]

        total = len(filtered)
        start = max(0, (max(1, page) - 1) * page_size)
        return {
            "items": filtered[start : start + page_size],
            "total": total,
            "page": max(1, page),
            "page_size": page_size,
            "has_more": (start + page_size) < total,
            "facets": facets,
        }

    @staticmethod
    def _compute_facets(items: list[dict[str, Any]], lc_counts: dict[str, int]) -> dict[str, Any]:
        cats: dict[str, int] = {}
        fmts: dict[str, int] = {}
        topics: dict[str, int] = {}
        sources: dict[str, int] = {}
        readiness: dict[str, int] = {"RED": 0, "AMBER": 0, "BLUE": 0, "GREEN": 0}
        for it in items:
            cats[it["category"]] = cats.get(it["category"], 0) + 1
            sources[it["source"]] = sources.get(it["source"], 0) + 1
            for f in it["formats"]:
                fmts[f] = fmts.get(f, 0) + 1
            for t in it["topics"]:
                topics[t] = topics.get(t, 0) + 1
            for rk in readiness:
                if int((it["readiness"] or {}).get(rk, 0)) > 0:
                    readiness[rk] += 1
        return {
            "categories": sorted(cats.items(), key=lambda x: (-x[1], x[0])),
            "formats": sorted(fmts.items(), key=lambda x: (-x[1], x[0])),
            "topics": sorted(topics.items(), key=lambda x: (-x[1], x[0]))[:24],
            "sources": sorted(sources.items(), key=lambda x: (-x[1], x[0])),
            "readiness": readiness,
            "lifecycle": lc_counts,
        }

    def search_units(
        self,
        q: str,
        *,
        format_tag: str = "",
        category: str = "",
        readiness: str = "",
        limit: int = 30,
        public_only: bool = False,
    ) -> dict[str, Any]:
        """Hybrid lexical (BM25) + semantic (pgvector HNSW / cosine) RRF search over units."""
        self.ensure_all_indexed(once=True)
        with self.store.tx() as db:
            rows = db.execute(
                "SELECT u.*, d.title AS deck_title, d.visibility, c.category, c.lifecycle"
                " FROM unit_index u"
                " JOIN decks d ON d.id = u.deck_id"
                " JOIN deck_catalog c ON c.deck_id = u.deck_id"
                " WHERE c.lifecycle != 'trashed'"
            ).fetchall()

        pool = [
            r
            for r in rows
            if (not public_only or (r["visibility"] or "private") != "private")
            and (not category or r["category"] == category)
            and (not readiness or (r["readiness"] or "") == readiness.upper())
            and (not format_tag or format_tag in json.loads(r["formats_json"] or "[]"))
        ]
        if not pool:
            return {"hits": [], "engine": "pgvector+rrf" if self.store.has_pgvector else "bm25+cosine_rrf"}

        by_key = {(int(r["deck_id"]), int(r["slide_n"])): r for r in pool}
        keys = list(by_key.keys())
        clean_q = q.strip()
        if not clean_q:
            ordered = sorted(keys, key=lambda k: (-k[0], k[1]))[:limit]
            return {"hits": [self._unit_hit(by_key[k], 1.0) for k in ordered], "engine": "filter_only"}

        docs = [f"{by_key[k]['title']}\n{by_key[k]['search_text']}" for k in keys]
        bm25_scores = bm25(clean_q, docs)
        lex_ranked = [
            keys[i]
            for i in sorted(range(len(keys)), key=lambda idx: (-bm25_scores[idx], idx))
            if bm25_scores[i] > 0
        ][:80]

        q_vec = self.embedder.embed([clean_q])[0]
        vec_ranked = self._vector_candidates(q_vec, by_key, keys)
        fused = rrf_fuse([lex_ranked, vec_ranked]) if lex_ranked else [(k, 0.01) for k in vec_ranked[:limit]]
        top_hits = [self._unit_hit(by_key[k], round(score, 5)) for k, score in fused[:limit] if k in by_key]
        return {
            "hits": top_hits,
            "engine": "pgvector_hnsw+rrf" if self.store.has_pgvector else "sqlite_hybrid+rrf",
        }

    def _vector_candidates(
        self, q_vec: Sequence[float], by_key: dict[tuple[int, int], Any], keys: list[tuple[int, int]]
    ) -> list[Any]:
        if self.store.is_postgres and self.store.has_pgvector:
            with self.store.tx() as db:
                v_rows = db.execute(
                    "SELECT deck_id, slide_n FROM unit_index WHERE embedding_vec IS NOT NULL"
                    " ORDER BY embedding_vec <=> CAST(? AS vector(1024)) LIMIT 80",
                    (vector_literal(q_vec),),
                ).fetchall()
            return [
                (int(r["deck_id"]), int(r["slide_n"]))
                for r in v_rows
                if (int(r["deck_id"]), int(r["slide_n"])) in by_key
            ]
        scored = [(k, cosine_sim(q_vec, json.loads(by_key[k]["vec_json"] or "[]"))) for k in keys]
        scored.sort(key=lambda kv: (-kv[1], kv[0]))
        return [k for k, sim in scored[:80] if sim > 0.05]

    @staticmethod
    def _unit_hit(r: Any, score: float) -> dict[str, Any]:
        return {
            "deck_id": int(r["deck_id"]),
            "deck_title": str(r["deck_title"]),
            "category": str(r["category"]),
            "slide_n": int(r["slide_n"]),
            "kind": str(r["kind"]),
            "title": str(r["title"]),
            "snippet": str(r["search_text"] or "")[:240],
            "formats": json.loads(r["formats_json"] or "[]"),
            "readiness": r["readiness"],
            "scrutiny_score": float(r["scrutiny_score"]) if r["scrutiny_score"] is not None else None,
            "score": score,
        }
