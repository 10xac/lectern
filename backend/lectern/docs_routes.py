"""Read-only Documentation Library routes (``/docs-library``) serving ``docs/**/*.md``."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException

LEAD_DOC = "user-guide-and-metrics.md"
TITLE_RE = re.compile(r"^#\s+(.+)$", re.MULTILINE)


def _docs_root() -> Path:
    here = Path(__file__).resolve()
    for candidate in (here.parents[2] / "docs", Path("/app/docs"), Path.cwd() / "docs"):
        if candidate.is_dir():
            return candidate
    return here.parents[2] / "docs"


def _extract_title_and_summary(rel_path: str, text: str) -> tuple[str, str]:
    m = TITLE_RE.search(text)
    title = m.group(1).strip() if m else Path(rel_path).stem.replace("-", " ").title()
    summary = ""
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith(("#", ">", "|", "-", "*", "`", "$$")):
            continue
        summary = s[:200]
        break
    return title, summary


def list_docs(root: Path | None = None) -> list[dict[str, Any]]:
    """Return metadata for every markdown document under ``docs/``."""
    base = (root or _docs_root()).resolve()
    if not base.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for p in sorted(base.rglob("*.md")):
        rel = p.relative_to(base).as_posix()
        try:
            text = p.read_text(encoding="utf-8")
        except OSError:
            continue
        title, summary = _extract_title_and_summary(rel, text)
        group = "Specs & Architecture" if rel.startswith("specs/") else "Guides & Concepts"
        items.append(
            {
                "path": rel,
                "title": title,
                "group": group,
                "summary": summary,
                "featured": rel == LEAD_DOC,
            }
        )
    items.sort(
        key=lambda d: (
            0 if d["path"] == LEAD_DOC else (1 if d["group"] == "Guides & Concepts" else 2),
            d["path"],
        )
    )
    return items


def read_doc(doc_path: str, root: Path | None = None) -> dict[str, Any]:
    """Safely read one markdown file inside ``docs/`` without path traversal."""
    base = (root or _docs_root()).resolve()
    clean = doc_path.strip().lstrip("/") or LEAD_DOC
    if not clean.endswith(".md"):
        clean = f"{clean}.md"
    target = (base / clean).resolve()
    if base not in target.parents or not target.is_file():
        raise HTTPException(404, f"no document {doc_path!r}")
    text = target.read_text(encoding="utf-8")
    rel = target.relative_to(base).as_posix()
    title, summary = _extract_title_and_summary(rel, text)
    return {
        "path": rel,
        "title": title,
        "group": "Specs & Architecture" if rel.startswith("specs/") else "Guides & Concepts",
        "summary": summary,
        "markdown": text,
    }


def add_docs_routes(app: FastAPI) -> None:
    @app.get("/docs-library")
    def get_docs_index() -> dict[str, Any]:
        return {"items": list_docs()}

    @app.get("/docs-library/{doc_path:path}")
    def get_doc_file(doc_path: str) -> dict[str, Any]:
        return read_doc(doc_path)
