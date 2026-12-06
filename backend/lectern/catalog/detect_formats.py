"""Format detection, legacy geodesic prefix extraction and deterministic taxonomy synthesis."""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from lectern.models import Deck, Slide
from lectern.search import STOPWORDS

LEGACY_GEODESIC_RE = re.compile(
    r"^\s*\[(RED|AMBER|BLUE|GREEN)(?:\s*[^\]0-9]*Scrutiny\s*([0-9]+(?:\.[0-9]+)?))?\]\s*(.+)$",
    re.IGNORECASE,
)
INLINE_MATH_RE = re.compile(r"(\$\$[\s\S]+?\$\$|\$[^$\n]{1,200}\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))")
MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\(([^)]+)\)")
MD_VIDEO_RE = re.compile(r"@\[video\]\(([^)]+)\)", re.IGNORECASE)
VIDEO_EXT_RE = re.compile(r"\.(mp4|webm|mov|m4v)(\?|$)", re.IGNORECASE)
AUDIO_EXT_RE = re.compile(r"\.(mp3|wav|ogg|m4a)(\?|$)", re.IGNORECASE)
VIDEO_HOST_RE = re.compile(r"(youtube\.com|youtu\.be|vimeo\.com|loom\.com)", re.IGNORECASE)
WORD_RE = re.compile(r"[a-z][a-z0-9_-]{3,}")

EXTRA_STOP = STOPWORDS | {
    "slide",
    "section",
    "unit",
    "figure",
    "table",
    "readiness",
    "scrutiny",
    "concept",
    "mastery",
    "summary",
    "warning",
    "http",
    "https",
    "true",
    "false",
    "none",
    "null",
}


def extract_legacy_geodesic(
    title: str, spec: dict[str, Any] | None
) -> tuple[str, dict[str, Any] | None, bool]:
    """Strip ``[RED · Scrutiny 0.86]`` from ``title`` and store structured ``spec['geodesic']``."""
    m = LEGACY_GEODESIC_RE.match(title or "")
    if not m:
        return title, spec, False
    readiness = m.group(1).upper()
    score = float(m.group(2)) if m.group(2) else None
    clean_title = m.group(3).strip()
    next_spec = dict(spec or {})
    raw_geo = next_spec.get("geodesic")
    geo: dict[str, Any] = dict(raw_geo) if isinstance(raw_geo, dict) else {}
    geo.setdefault("readiness", readiness)
    if score is not None:
        geo.setdefault("scrutiny_score", score)
    next_spec["geodesic"] = geo
    return clean_title, next_spec, True


def geodesic_of(slide: Slide) -> tuple[str | None, float | None]:
    """Return ``(readiness, scrutiny_score)`` from ``slide.spec['geodesic']`` if present."""
    spec = slide.spec or {}
    raw_geo = spec.get("geodesic")
    geo: dict[str, Any] = raw_geo if isinstance(raw_geo, dict) else {}
    raw_r = str(geo.get("readiness") or spec.get("readiness") or "").upper()
    readiness = raw_r if raw_r in ("RED", "AMBER", "BLUE", "GREEN") else None
    raw_s = geo.get("scrutiny_score", spec.get("scrutiny_score"))
    score = float(raw_s) if isinstance(raw_s, int | float) else None
    return readiness, score


def detect_unit_formats(slide: Slide) -> list[str]:
    """Detect modality + rich media/content formats present inside a single unit."""
    tags: set[str] = {slide.kind or "slide"}
    spec = slide.spec or {}
    raw_blocks = spec.get("blocks")
    blocks: list[Any] = raw_blocks if isinstance(raw_blocks, list) else []
    for b in blocks:
        if not isinstance(b, dict):
            continue
        btype = str(b.get("type") or "")
        if btype == "math":
            tags.add("math")
        elif btype == "code":
            tags.add("code")
        elif btype == "table":
            tags.add("table")
        elif btype == "image":
            tags.add("image")
        elif btype in ("video", "embed"):
            tags.add("video")
        elif btype == "audio":
            tags.add("audio")

    if slide.kind == "media":
        mk = str(spec.get("media_kind") or "")
        if mk in ("image", "video", "audio"):
            tags.add(mk)

    text = f"{slide.body}\n{spec.get('markdown', '')}"
    html = slide.html or ""
    if INLINE_MATH_RE.search(text):
        tags.add("math")
    if "```" in text or "<pre" in html:
        tags.add("code")
    if MD_VIDEO_RE.search(text) or "<video" in html or VIDEO_HOST_RE.search(text):
        tags.add("video")
    for im in MD_IMAGE_RE.finditer(text):
        url = im.group(1)
        if VIDEO_EXT_RE.search(url) or VIDEO_HOST_RE.search(url):
            tags.add("video")
        elif AUDIO_EXT_RE.search(url):
            tags.add("audio")
        else:
            tags.add("image")
    if "<img" in html or "<svg" in html:
        tags.add("image")
    return sorted(tags)


def infer_deck_taxonomy(deck: Deck, formats: list[str], verdicts: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic category, topic tags and abstract synthesis (offline baseline)."""
    corpus = " ".join([deck.title, *(f"{s.title} {s.body[:600]}" for s in deck.slides[:25])]).lower()
    fset = set(formats)

    if deck.source == "dossier" or ("math" in fset and ("markdown" in fset or "doc" in fset)):
        if any(w in corpus for w in ("theorem", "lemma", "proof", "affine", "sheaf", "cohomology", "paper")):
            category = "Research & Mathematics"
        else:
            category = "Architecture & Dossiers"
    elif "code" in fset or any(w in corpus for w in ("api", "database", "distributed", "kafka", "latency")):
        category = "Engineering & Systems"
    elif "table" in fset or deck.source == "table":
        category = "Data & Benchmarks"
    elif "graph" in fset or deck.source == "graph":
        category = "Concept & Knowledge Graphs"
    elif "video" in fset or "image" in fset or deck.source == "media":
        category = "Media & Lectures"
    else:
        category = "Presentations & Briefs"

    counts: Counter[str] = Counter()
    for w in WORD_RE.findall(corpus):
        if w not in EXTRA_STOP and not w.isdigit():
            counts[w.replace("_", "-")] += 1
    topics = [w for w, _ in counts.most_common(6)]

    assimilated = sum(1 for v in verdicts if str(v.get("verdict", "")).startswith("assimilat"))
    lead = next((s.body.splitlines()[0].strip() for s in deck.slides if s.body.strip()), deck.title)
    summary = f"{len(deck.slides)}-unit {category.lower()} workspace ({', '.join(formats[:4])}). {lead[:160]}"
    if assimilated:
        summary = f"[{assimilated} verified verdicts] {summary}"
    return {"category": category, "topics": topics, "summary": summary[:300]}
