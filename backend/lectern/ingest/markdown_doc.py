"""Markdown and long-form document ingest (``.md``, ``.markdown``, ``.txt``) → ``Deck``.

Splits a document into logical section units (``kind="markdown"`` or ``kind="doc"``) along H2
headings (``## ``), keeping an opening H1/abstract preamble when present. Extracts structured
blocks (headings, paragraphs, display math ``$$…$$``, GFM tables, callouts, fenced code) and
assigns deterministic ``data-lectern-id`` element ids (``sec-1``, ``eq-1``, ``tbl-1``, ``code-1``,
``quote-1``, ``p-1``) so DNA and Ledger records can anchor to exact equations, claims or tables.
"""

from __future__ import annotations

import re
from pathlib import PurePath
from typing import Any

from lectern.models import Deck, IngestError, Slide, UnitKind

HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")
STANDALONE_MEDIA_RE = re.compile(r"^(@\[video\]|!\[([^\]]*)\])\(([^)\s]+)(?:\s+\"([^\"]+)\")?\)\s*$", re.I)
VIDEO_URL_RE = re.compile(r"(\.(mp4|webm|mov|m4v)(\?|$)|youtube\.com|youtu\.be|vimeo\.com|loom\.com)", re.I)
AUDIO_URL_RE = re.compile(r"\.(mp3|wav|ogg|m4a)(\?|$)", re.I)


def _read_fence(lines: list[str], i: int) -> tuple[str, str, int]:
    lang = lines[i].strip()[3:].strip()
    buf: list[str] = []
    i += 1
    while i < len(lines) and not lines[i].strip().startswith("```"):
        buf.append(lines[i])
        i += 1
    return lang, "\n".join(buf), i + 1


def _read_math(lines: list[str], i: int) -> tuple[str, int]:
    stripped = lines[i].strip()
    if len(stripped) > 4 and stripped.endswith("$$"):
        return stripped[2:-2].strip(), i + 1
    buf = [stripped[2:]] if len(stripped) > 2 else []
    i += 1
    while i < len(lines) and not lines[i].strip().endswith("$$"):
        buf.append(lines[i])
        i += 1
    if i < len(lines):
        if tail := lines[i].strip()[:-2].strip():
            buf.append(tail)
        i += 1
    return "\n".join(buf).strip(), i


def _read_table(lines: list[str], i: int) -> tuple[list[str], list[list[str]], int]:
    t_lines: list[str] = []
    while i < len(lines) and lines[i].strip().startswith("|"):
        t_lines.append(lines[i].strip())
        i += 1
    headers = [c.strip() for c in t_lines[0].strip("|").split("|")]
    rows = [[c.strip() for c in ln.strip("|").split("|")] for ln in t_lines[2:]]
    return headers, rows, i


def _read_quote(lines: list[str], i: int) -> tuple[str, int]:
    q_lines: list[str] = []
    while i < len(lines) and lines[i].strip().startswith(">"):
        q_lines.append(re.sub(r"^>\s?", "", lines[i].strip()))
        i += 1
    return "\n".join(q_lines).strip(), i


def _parse_blocks(markdown: str) -> tuple[list[dict[str, Any]], list[dict[str, str]], list[str]]:
    """Parse Markdown into renderable blocks, pickable element descriptors and plain-text lines."""
    lines = markdown.splitlines()
    blocks: list[dict[str, Any]] = []
    elements: list[dict[str, str]] = []
    plain: list[str] = []
    counts = {"sec": 0, "eq": 0, "tbl": 0, "code": 0, "quote": 0, "fig": 0, "vid": 0, "p": 0}
    i = 0

    def next_id(prefix: str, tag: str, label: str) -> str:
        counts[prefix] += 1
        eid = f"{prefix}-{counts[prefix]}"
        elements.append({"id": eid, "tag": tag, "label": label[:120]})
        return eid

    while i < len(lines):
        raw, stripped = lines[i], lines[i].strip()
        if not stripped:
            i += 1
        elif stripped.startswith("```"):
            lang, code, i = _read_fence(lines, i)
            eid = next_id("code", "pre", f"code ({lang})" if lang else "code block")
            blocks.append({"type": "code", "id": eid, "lang": lang, "text": code})
            plain.append(code)
        elif stripped.startswith("$$"):
            expr, i = _read_math(lines, i)
            eid = next_id("eq", "math", expr.splitlines()[0][:80] if expr else "equation")
            blocks.append({"type": "math", "id": eid, "latex": expr})
            plain.append(expr)
        elif mm := STANDALONE_MEDIA_RE.match(stripped):
            is_vid_tag = mm.group(1).lower().startswith("@[video")
            caption = (mm.group(4) or mm.group(2) or "").strip()
            src = mm.group(3).strip()
            if is_vid_tag or VIDEO_URL_RE.search(src):
                eid = next_id("vid", "video", caption or src[:80])
                blocks.append({"type": "video", "id": eid, "src": src, "caption": caption})
            elif AUDIO_URL_RE.search(src):
                eid = next_id("vid", "audio", caption or src[:80])
                blocks.append({"type": "audio", "id": eid, "src": src, "caption": caption})
            else:
                eid = next_id("fig", "figure", caption or src[:80])
                blocks.append({"type": "image", "id": eid, "src": src, "caption": caption})
            if caption:
                plain.append(caption)
            i += 1
        elif m := HEADING_RE.match(raw):
            level, text = len(m.group(1)), m.group(2).strip()
            blocks.append(
                {"type": "heading", "id": next_id("sec", f"h{level}", text), "level": level, "text": text}
            )
            plain.append(text)
            i += 1
        elif stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|?[\s:-]+\|", lines[i + 1]):
            headers, rows, i = _read_table(lines, i)
            blocks.append(
                {
                    "type": "table",
                    "id": next_id("tbl", "table", ", ".join(headers[:4])),
                    "columns": headers,
                    "rows": rows,
                }
            )
            plain.extend(" | ".join(r) for r in [headers, *rows])
        elif stripped.startswith(">"):
            text, i = _read_quote(lines, i)
            blocks.append(
                {"type": "quote", "id": next_id("quote", "blockquote", text[:80] or "callout"), "text": text}
            )
            plain.append(text)
        else:
            p_lines: list[str] = []
            while i < len(lines):
                cur = lines[i].strip()
                if (
                    not cur
                    or cur.startswith(("```", "$$", ">", "#"))
                    or STANDALONE_MEDIA_RE.match(cur)
                    or (cur.startswith("|") and i + 1 < len(lines) and "|" in lines[i + 1])
                ):
                    break
                p_lines.append(lines[i])
                i += 1
            if para := "\n".join(p_lines).strip():
                blocks.append({"type": "paragraph", "id": next_id("p", "p", para[:80]), "text": para})
                plain.append(para)
    return blocks, elements, plain


def build_markdown_unit(n: int, raw_md: str, fallback_title: str = "", kind: UnitKind = "markdown") -> Slide:
    """Turn one Markdown or document section into a ``Slide`` with ``kind`` and structured ``spec``."""
    lines = raw_md.strip().splitlines()
    title, body_start = fallback_title, 0
    if lines and (m := HEADING_RE.match(lines[0])):
        title = title or m.group(2).strip()
        body_start = 1
    elif lines and not title:
        title, body_start = lines[0].strip()[:120], 1
    blocks, elements, plain = _parse_blocks(raw_md)
    rest_lines = "\n".join(lines[body_start:]).strip()
    body = rest_lines if rest_lines else ("\n".join(plain[1:] if body_start and len(plain) > 1 else plain))
    return Slide(
        n=n,
        kind=kind,
        title=title or f"Section {n}",
        body=body.strip(),
        spec={"markdown": raw_md.strip(), "blocks": blocks, "elements": elements},
    )


def _split_sections(text: str) -> tuple[str, list[str]]:
    doc_title, in_fence = "", False
    sections: list[list[str]] = [[]]
    for line in text.splitlines():
        if line.strip().startswith("```"):
            in_fence = not in_fence
        if not in_fence and line.startswith("# ") and not doc_title:
            doc_title = line[2:].strip()
        if not in_fence and line.startswith("## ") and any(ln.strip() for ln in sections[-1]):
            sections.append([line])
        else:
            sections[-1].append(line)
    return doc_title, ["\n".join(sec).strip() for sec in sections if any(ln.strip() for ln in sec)]


def parse(data: bytes, name: str = "document.md") -> Deck:
    """Parse a Markdown or plain-text document into a multi-section ``Deck``."""
    text = data.decode("utf-8", errors="replace").strip()
    if not text:
        raise IngestError(f"{name}: document is empty")
    kind: UnitKind = "doc" if name.lower().endswith(".txt") else "markdown"
    doc_title, sections = _split_sections(text)
    stem = PurePath(name).stem
    title = (
        doc_title or (sections[0].splitlines()[0].lstrip("# ").strip()[:120] if sections else stem) or stem
    )
    slides = [build_markdown_unit(i, sec, kind=kind) for i, sec in enumerate(sections, start=1)]
    return Deck(title=title, source="markdown", slides=slides)
