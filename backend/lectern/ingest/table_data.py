"""Tabular data ingest (``.csv``, ``.tsv``, ``.table.json``) → ``Deck``.

Turns CSV, TSV or JSON table payloads into interactive ``kind="table"`` units with column metadata,
numeric summary statistics, searchable BM25 row text, and pickable ``col-<i>`` / ``row-<i>``
element anchors for DNA and Ledger attribution.
"""

from __future__ import annotations

import csv
import io
import json
from pathlib import PurePath

from lectern.models import Deck, IngestError, Slide

ROWS_PER_UNIT = 120


def _numeric_stats(columns: list[str], rows: list[list[str]]) -> dict[str, dict[str, float]]:
    stats: dict[str, dict[str, float]] = {}
    for idx, col in enumerate(columns):
        nums: list[float] = []
        for row in rows:
            if idx >= len(row):
                continue
            cell = row[idx].strip().rstrip("%").replace(",", "")
            if not cell:
                continue
            try:
                nums.append(float(cell))
            except ValueError:
                nums = []
                break
        if nums:
            stats[col] = {
                "min": round(min(nums), 4),
                "max": round(max(nums), 4),
                "mean": round(sum(nums) / len(nums), 4),
            }
    return stats


def build_table_unit(
    n: int,
    title: str,
    columns: list[str],
    rows: list[list[str]],
    notes: str = "",
) -> Slide:
    """Construct a ``Slide(kind='table')`` with searchable row text and pickable element anchors."""
    clean_cols = [str(c).strip() or f"col_{i + 1}" for i, c in enumerate(columns)]
    norm_rows = [
        [str(cell) for cell in r[: len(clean_cols)]] + [""] * max(0, len(clean_cols) - len(r)) for r in rows
    ]
    stats = _numeric_stats(clean_cols, norm_rows)
    elements = [
        *[{"id": f"col-{i}", "tag": "th", "label": col} for i, col in enumerate(clean_cols)],
        *[
            {"id": f"row-{i}", "tag": "tr", "label": f"Row {i}: " + " · ".join(r[:3])[:90]}
            for i, r in enumerate(norm_rows[:80], start=1)
        ],
    ]
    body_lines = ["Columns: " + ", ".join(clean_cols)]
    for i, r in enumerate(norm_rows, start=1):
        pairs = ", ".join(f"{col}={val}" for col, val in zip(clean_cols, r, strict=False) if val != "")
        body_lines.append(f"Row {i}: {pairs}")
    return Slide(
        n=n,
        kind="table",
        title=title or f"Table {n}",
        body="\n".join(body_lines),
        notes=notes,
        spec={
            "columns": clean_cols,
            "rows": norm_rows,
            "row_count": len(norm_rows),
            "stats": stats,
            "elements": elements,
        },
    )


def _from_json(data: bytes, name: str, stem: str) -> Deck:
    try:
        doc = json.loads(data)
    except ValueError as exc:
        raise IngestError(f"{name}: not valid JSON") from exc
    if isinstance(doc, list) and doc and all(isinstance(r, dict) for r in doc):
        cols = list(dict.fromkeys(k for r in doc for k in r))
        rows = [[str(r.get(c, "")) for c in cols] for r in doc]
        return Deck(title=stem, source="table", slides=[build_table_unit(1, stem, cols, rows)])
    if isinstance(doc, dict) and isinstance(doc.get("columns"), list) and isinstance(doc.get("rows"), list):
        title = str(doc.get("title") or stem).strip() or stem
        cols = [str(c) for c in doc["columns"]]
        raw_rows = doc["rows"]
        rows = [
            [str(r.get(c, "")) for c in cols] if isinstance(r, dict) else [str(v) for v in r]
            for r in raw_rows
            if isinstance(r, list | dict)
        ]
        return Deck(title=title, source="table", slides=[build_table_unit(1, title, cols, rows)])
    raise IngestError(f"{name}: table JSON needs 'columns' and 'rows' or an array of objects")


def parse(data: bytes, name: str = "data.csv") -> Deck:
    """Parse ``.csv``, ``.tsv`` or tabular ``.json`` bytes into a ``Deck`` of ``table`` units."""
    lower = name.lower()
    stem = PurePath(name).stem.removesuffix(".table")
    if lower.endswith(".json") or data[:256].lstrip().startswith((b"{", b"[")):
        return _from_json(data, name, stem)
    text = data.decode("utf-8", errors="replace").strip()
    if not text:
        raise IngestError(f"{name}: table is empty")
    delim = "\t" if lower.endswith(".tsv") else ","
    parsed = [r for r in csv.reader(io.StringIO(text), delimiter=delim) if any(c.strip() for c in r)]
    if len(parsed) < 2:
        raise IngestError(f"{name}: table needs a header row and at least one data row")
    header, body = parsed[0], parsed[1:]
    chunks = [body[i : i + ROWS_PER_UNIT] for i in range(0, len(body), ROWS_PER_UNIT)]
    slides = [
        build_table_unit(
            idx,
            stem if len(chunks) == 1 else f"{stem} (rows {i + 1}-{i + len(part)})",
            header,
            part,
        )
        for idx, (i, part) in enumerate(
            ((k * ROWS_PER_UNIT, chunk) for k, chunk in enumerate(chunks)), start=1
        )
    ]
    return Deck(title=stem, source="table", slides=slides)
