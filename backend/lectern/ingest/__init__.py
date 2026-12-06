"""Ingest adapters: each turns one source format into the same ``Deck`` model."""

from __future__ import annotations

from collections.abc import Callable

from lectern.ingest import (
    graph_data,
    gslides,
    html_artifact,
    markdown_doc,
    media_unit,
    nabla_dossier,
    pptx,
    table_data,
)
from lectern.ingest.detect import detect
from lectern.models import Deck, SourceKind

ADAPTERS: dict[SourceKind, Callable[[bytes, str], Deck]] = {
    "html": html_artifact.parse,
    "pptx": pptx.parse,
    "gslides": gslides.parse,
    "dossier": nabla_dossier.parse,
    "markdown": markdown_doc.parse,
    "table": table_data.parse,
    "graph": graph_data.parse,
    "media": media_unit.parse,
}

__all__ = ["ADAPTERS", "detect"]
