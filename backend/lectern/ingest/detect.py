"""Sniff what kind of deck a file is, from its name and its first bytes."""

from __future__ import annotations

import json

from lectern.models import IngestError, SourceKind

ZIP_MAGIC = b"PK\x03\x04"


def detect(name: str, data: bytes) -> SourceKind:
    """``pptx`` (a zip), ``dossier`` (Nabla JSON), ``gslides`` (Slides API JSON) or ``html``."""
    lower = name.lower()
    head = data[:512].lstrip()
    if data.startswith(ZIP_MAGIC):
        if lower.endswith(".pptx") or b"ppt/" in data[:4096]:
            return "pptx"
        raise IngestError(f"{name}: a zip file that is not a .pptx")
    if head.startswith(b"{") or lower.endswith(".nabla.json"):
        try:
            doc = json.loads(data)
        except ValueError as exc:
            raise IngestError(f"{name}: not valid JSON") from exc
        if isinstance(doc, dict):
            if doc.get("schema_version") == "nabla-dossier/1.0" or lower.endswith(".nabla.json"):
                return "dossier"
            if isinstance(doc.get("slides"), list):
                return "gslides"
        raise IngestError(f"{name}: JSON without a 'slides' list or Nabla dossier schema_version")
    if head.startswith(b"<") or lower.endswith((".html", ".htm")):
        return "html"
    raise IngestError(f"{name}: unknown deck format (expected .html, .pptx, .nabla.json or Slides JSON)")
