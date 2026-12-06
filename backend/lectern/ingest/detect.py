"""Sniff what kind of workspace or deck a file is, from its name and its first bytes."""

from __future__ import annotations

import json

from lectern.ingest.media_unit import ALL_MEDIA_EXTS
from lectern.models import IngestError, SourceKind

ZIP_MAGIC = b"PK\x03\x04"
MEDIA_MAGICS = (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF87a", b"GIF89a")


def _detect_json(name: str, lower: str, data: bytes) -> SourceKind:
    try:
        doc = json.loads(data)
    except ValueError as exc:
        raise IngestError(f"{name}: not valid JSON") from exc
    if isinstance(doc, dict):
        ver = str(doc.get("schema_version") or "")
        if ver.startswith("nabla-dossier/") or lower.endswith(".nabla.json"):
            return "dossier"
        if isinstance(doc.get("slides"), list):
            return "gslides"
        if lower.endswith(".graph.json") or isinstance(doc.get("graphs"), list):
            return "graph"
        if isinstance(doc.get("nodes"), list) and ("edges" in doc or "links" in doc):
            return "graph"
        if lower.endswith(".table.json") or (
            isinstance(doc.get("columns"), list) and isinstance(doc.get("rows"), list)
        ):
            return "table"
    if isinstance(doc, list) and doc and all(isinstance(r, dict) for r in doc):
        return "table"
    raise IngestError(
        f"{name}: JSON without a 'slides' list, graph 'nodes', table 'columns'"
        " or Nabla dossier schema_version"
    )


def detect(name: str, data: bytes) -> SourceKind:
    """Sniff ``pptx``, ``dossier``, ``gslides``, ``graph``, ``table``, ``markdown`` or ``html``."""
    lower = name.lower()
    head = data[:512].lstrip()
    if data.startswith(ZIP_MAGIC):
        if lower.endswith(".pptx") or b"ppt/" in data[:4096]:
            return "pptx"
        raise IngestError(f"{name}: a zip file that is not a .pptx")
    if lower.endswith(tuple(ALL_MEDIA_EXTS)) or data.startswith(MEDIA_MAGICS):
        if lower.endswith(".svg") or not lower.endswith(tuple(ALL_MEDIA_EXTS)):
            return "media"
        return "media"
    if lower.endswith((".md", ".markdown", ".txt")):
        return "markdown"
    if lower.endswith((".csv", ".tsv")):
        return "table"
    if (
        head.startswith(b"{")
        or lower.endswith(".json")
        or (head.startswith(b"[") and lower.endswith(".json"))
    ):
        return _detect_json(name, lower, data)
    if head.startswith(b"<") or lower.endswith((".html", ".htm")):
        return "html"
    raise IngestError(
        f"{name}: unknown deck format"
        " (expected .html, .pptx, .md, .csv, .nabla.json, graph/table JSON or Slides JSON)"
    )
