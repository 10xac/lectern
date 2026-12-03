"""Nabla geodesic dossier (``.nabla.json``, ``schema_version = "nabla-dossier/1.0"``) → ``Deck``.

Pure JSON data contract with zero runtime dependency on ``nabla``. Each geodesic unit becomes a
1-indexed ``Slide`` with structured text for BM25 retrieval, Nabla lineage notes, a sandboxed
``960x540`` HTML review card, and a twin-tailored ``Slide.agent`` persona layer. Top-level
``influences`` parse into ``lectern.dna.InfluenceIn`` records for automatic DNA import.
"""

from __future__ import annotations

import json
from html import escape
from pathlib import PurePath
from typing import Any

from pydantic import ValidationError

from lectern.dna import InfluenceIn
from lectern.models import Deck, IngestError, Slide

SCHEMA_VERSION = "nabla-dossier/1.0"
PALETTE: dict[str, tuple[str, str, str]] = {
    "RED": ("#dc2626", "#fef2f2", "#fecaca"),
    "AMBER": ("#d97706", "#fffbeb", "#fde68a"),
    "BLUE": ("#2563eb", "#eff6ff", "#bfdbfe"),
    "GREEN": ("#16a34a", "#f0fdf4", "#bbf7d0"),
}
CARD_STYLE = (
    "<style>body{margin:0;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif}"
    ".nc{width:960px;height:540px;box-sizing:border-box;padding:28px 34px;background:#fff;"
    "display:flex;flex-direction:column;gap:14px;overflow:hidden}"
    ".nh{display:flex;align-items:center;justify-content:space-between;gap:12px}"
    ".np{border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700;letter-spacing:.03em}"
    ".nt{margin:0;font-size:26px;line-height:1.2;color:#0f172a}.nr{display:flex;flex-wrap:wrap;gap:6px}"
    ".nk{background:#f3f4f6;border:1px solid #d1d5db;border-radius:999px;padding:3px 10px;font-size:12px}"
    ".nb{padding:10px 14px;border-radius:6px;font-size:14px;line-height:1.45;color:#111827}"
    ".nx{margin:0;padding:12px 14px;background:#0f172a;color:#e2e8f0;border-radius:8px;"
    "font:13px/1.45 ui-monospace,SFMono-Regular,monospace;overflow:auto;max-height:200px}"
    ".nw{margin-top:auto;padding:8px 12px;background:#fff7ed;border:1px solid #fed7aa;"
    "border-radius:6px;font-size:12px;color:#9a3412}</style>"
)


def _load_doc(data: bytes, name: str) -> dict[str, Any]:
    """Decode bytes as JSON and verify the Nabla dossier schema version."""
    try:
        doc = json.loads(data)
    except ValueError as exc:
        raise IngestError(f"{name}: not valid JSON") from exc
    if not isinstance(doc, dict):
        raise IngestError(f"{name}: dossier must be a JSON object")
    if doc.get("schema_version") != SCHEMA_VERSION:
        raise IngestError(f"{name}: unsupported schema_version (expected {SCHEMA_VERSION!r})")
    return doc


def _str_list(value: Any) -> list[str]:
    return [str(v).strip() for v in value if str(v).strip()] if isinstance(value, list) else []


def _concepts_of(unit: dict[str, Any]) -> list[dict[str, Any]]:
    raw = unit.get("concepts")
    return [c for c in raw if isinstance(c, dict)] if isinstance(raw, list) else []


def _readiness_tag(unit: dict[str, Any]) -> tuple[str, str]:
    readiness = str(unit.get("readiness") or "AMBER").upper()
    score = unit.get("scrutiny_score")
    tag = f"{readiness} · Scrutiny {score:.2f}" if isinstance(score, int | float) else readiness
    return readiness, tag


def _concept_line(c: dict[str, Any]) -> str:
    cid, title = str(c.get("id") or "").strip(), str(c.get("title") or "").strip()
    label = f"{title} ({cid})" if cid and title and cid != title else (title or cid or "Concept")
    suffix = f" — mastery {m:.2f}" if isinstance(m := c.get("mastery"), int | float) else ""
    status = f" [{s}]" if (s := str(c.get("status") or "").strip()) else ""
    return f"Concept: {label}{suffix}{status}"


def _body_lines(unit: dict[str, Any], lineage: dict[str, Any]) -> str:
    readiness, _ = _readiness_tag(unit)
    metrics = [
        f"{lbl} {val:.2f}"
        for k, lbl in (("scrutiny_score", "scrutiny"), ("epistemic_gap", "gap"), ("nabla_risk", "risk"))
        if isinstance(val := unit.get(k), int | float)
    ]
    if unit.get("collapsed"):
        metrics.append("collapsed")
    lines = [f"Readiness: {readiness}" + (f" ({', '.join(metrics)})" if metrics else "")]
    lines.extend(_concept_line(c) for c in _concepts_of(unit))
    if bridge := str(unit.get("analogy_bridge") or "").strip():
        lines.append(f"Analogy bridge: {bridge}")
    body_md = str(unit.get("body_markdown") or "").strip()
    excerpt = str(unit.get("code_or_excerpt") or "").strip()
    if unit.get("collapsed"):
        if first := next((ln.strip() for ln in (body_md or excerpt).splitlines() if ln.strip()), ""):
            lines.append(f"Summary: {first}")
    else:
        lines.extend(ln.rstrip() for ln in f"{body_md}\n{excerpt}".splitlines() if ln.strip())
    lines.extend(f"Warning: {w}" for w in _str_list(lineage.get("warnings")))
    return "\n".join(lines)


def _notes_text(unit: dict[str, Any], lineage: dict[str, Any], stream: str, digest: str) -> str:
    parts: list[str] = []
    if events := _str_list(lineage.get("source_events")):
        parts.append(f"Source events: {', '.join(events)}")
    parts.extend(f"Rejected alternative: {alt}" for alt in _str_list(lineage.get("rejected_alternatives")))
    if prereqs := _str_list(unit.get("prerequisite_chain")):
        parts.append(f"Prerequisite chain: {' -> '.join(prereqs)}")
    if unit.get("collapsed"):
        for key, heading in (
            ("body_markdown", "Collapsed details"),
            ("code_or_excerpt", "Collapsed excerpt"),
        ):
            if text := str(unit.get(key) or "").strip():
                parts.append(f"{heading}:\n{text}")
    if stream:
        parts.append(f"Nabla stream: {stream}")
    if digest:
        parts.append(f"State digest: {digest}")
    return "\n".join(parts)


def _build_persona(unit: dict[str, Any], twin: dict[str, Any]) -> dict[str, Any]:
    readiness, _ = _readiness_tag(unit)
    who = str(twin.get("display_name") or twin.get("user_id") or "the reviewer").strip()
    anchors = _str_list(twin.get("known_anchors_used"))
    focus = [
        str(c.get("id") or c.get("title") or "") for c in _concepts_of(unit) if c.get("id") or c.get("title")
    ]
    bits = [f"You are a Nabla review guide for {who} on a {readiness} geodesic unit."]
    if anchors:
        bits.append(f"Anchor explanations in their mastered concepts: {', '.join(anchors)}.")
    if focus:
        bits.append(f"Focus scrutiny on: {', '.join(focus)}.")
    if bridge := str(unit.get("analogy_bridge") or "").strip():
        bits.append(f"Use this analogy bridge when explaining trade-offs: {bridge}")
    return {"persona": " ".join(bits)[:1900]}


def _render_card_html(n: int, unit: dict[str, Any], twin: dict[str, Any], lineage: dict[str, Any]) -> str:
    readiness, tag = _readiness_tag(unit)
    accent, soft, border = PALETTE.get(readiness, PALETTE["AMBER"])
    raw_title = escape(str(unit.get("title") or unit.get("unit_id") or f"Unit {n}").strip(), quote=True)
    who = escape(str(twin.get("display_name") or twin.get("user_id") or "").strip(), quote=True)
    chips = "".join(
        f'<span class="nk">{escape(str(c.get("title") or c.get("id") or ""), quote=True)}'
        + (f" ({round(m * 100)}%)" if isinstance(m := c.get("mastery"), int | float) else "")
        + "</span>"
        for c in _concepts_of(unit)[:6]
    )
    bridge = escape(str(unit.get("analogy_bridge") or "").strip(), quote=True)
    bridge_html = (
        f'<div class="nb" style="background:{soft};border-left:4px solid {accent}">'
        f"<strong>Analogy bridge:</strong> {bridge}</div>"
        if bridge
        else ""
    )
    excerpt = escape(str(unit.get("code_or_excerpt") or unit.get("body_markdown") or "").strip(), quote=True)
    code_box = f'<pre class="nx" data-lectern-id="pre-1">{excerpt}</pre>' if excerpt else ""
    if unit.get("collapsed") and code_box:
        code_box = f"<details><summary>Collapsed boilerplate</summary>{code_box}</details>"
    warnings = _str_list(lineage.get("warnings"))
    warn_html = (
        f'<div class="nw"><strong>Nabla lineage:</strong> {escape(" · ".join(warnings), quote=True)}</div>'
        if warnings
        else ""
    )
    who_html = f'<span style="font-size:12px;color:#4b5563">{who}</span>' if who else ""
    pill_css = f"background:{soft};color:{accent};border:1px solid {border}"
    pill_html = f'<span class="np" style="{pill_css}">{escape(tag, quote=True)}</span>'
    return (
        f'{CARD_STYLE}<div class="nc" style="border-top:6px solid {accent}">'
        f'<div class="nh">{pill_html}{who_html}</div>'
        f'<h1 class="nt" data-lectern-id="h1-1">{raw_title}</h1>'
        f'<div class="nr">{chips}</div>{bridge_html}{code_box}{warn_html}</div>'
    )


def _to_slide(n: int, unit: dict[str, Any], twin: dict[str, Any], stream: str, digest: str) -> Slide:
    lineage = unit["nabla_lineage"] if isinstance(unit.get("nabla_lineage"), dict) else {}
    _, tag = _readiness_tag(unit)
    raw_title = str(unit.get("title") or unit.get("unit_id") or f"Unit {n}").strip()
    return Slide(
        n=n,
        title=f"[{tag}] {raw_title}",
        body=_body_lines(unit, lineage),
        notes=_notes_text(unit, lineage, stream, digest),
        html=_render_card_html(n, unit, twin, lineage),
        agent=_build_persona(unit, twin),
    )


def parse(data: bytes, name: str = "deck.nabla.json") -> Deck:
    """Parse a ``nabla-dossier/1.0`` JSON bundle into a ``Deck``."""
    doc = _load_doc(data, name)
    raw_units = doc.get("units")
    if not isinstance(raw_units, list) or not raw_units:
        raise IngestError(f"{name}: dossier must contain a non-empty 'units' list")
    if not all(isinstance(u, dict) for u in raw_units):
        raise IngestError(f"{name}: every entry in 'units' must be a JSON object")
    ordered = sorted(
        enumerate(raw_units),
        key=lambda p: p[1].get("order") if isinstance(p[1].get("order"), int) else p[0] + 1,
    )
    twin = doc["twin_projection"] if isinstance(doc.get("twin_projection"), dict) else {}
    stream, digest = str(doc.get("nabla_stream") or "").strip(), str(doc.get("state_digest") or "").strip()
    title = str(doc.get("title") or PurePath(name).stem).strip() or PurePath(name).stem
    slides = [_to_slide(i, u, twin, stream, digest) for i, (_, u) in enumerate(ordered, start=1)]
    return Deck(title=title, source="dossier", slides=slides)


def dossier_influences(data: bytes, name: str = "deck.nabla.json") -> list[InfluenceIn]:
    """Parse top-level ``influences`` from a ``nabla-dossier/1.0`` bundle into ``InfluenceIn`` models."""
    doc = _load_doc(data, name)
    raw = doc.get("influences")
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise IngestError(f"{name}: 'influences' must be a list")
    items: list[InfluenceIn] = []
    for idx, entry in enumerate(raw):
        try:
            items.append(InfluenceIn.model_validate(entry))
        except ValidationError as exc:
            raise IngestError(f"{name}: invalid influence at index {idx}: {exc}") from exc
    return items
