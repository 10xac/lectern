"""Standalone image, video and audio media ingest (``kind="media"``) → ``Deck``."""

from __future__ import annotations

import hashlib
from pathlib import PurePath
from typing import Literal

from lectern.models import Deck, IngestError, Slide

MediaKind = Literal["image", "video", "audio"]

IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"})
VIDEO_EXTS = frozenset({".mp4", ".webm", ".mov", ".m4v"})
AUDIO_EXTS = frozenset({".mp3", ".wav", ".ogg", ".m4a"})
ALL_MEDIA_EXTS = IMAGE_EXTS | VIDEO_EXTS | AUDIO_EXTS


def classify_media_ext(name: str) -> tuple[MediaKind, str]:
    ext = PurePath(name).suffix.lower()
    if ext in IMAGE_EXTS:
        return "image", ext.lstrip(".")
    if ext in VIDEO_EXTS:
        return "video", ext.lstrip(".")
    if ext in AUDIO_EXTS:
        return "audio", ext.lstrip(".")
    raise IngestError(f"{name}: unsupported media extension {ext!r}")


def media_blob_filename(name: str, data: bytes) -> str:
    """Deterministic 24-hex media filename matching ``deck_routes.MEDIA_NAME``."""
    _, ext = classify_media_ext(name)
    norm_ext = "jpg" if ext == "jpeg" else ext[:5]
    digest = hashlib.sha256(data).hexdigest()[:24]
    return f"{digest}.{norm_ext}"


def build_media_unit(
    n: int,
    *,
    title: str,
    media_kind: MediaKind,
    src: str,
    caption: str = "",
    size_bytes: int = 0,
) -> Slide:
    eid = "vid-1" if media_kind == "video" else ("aud-1" if media_kind == "audio" else "fig-1")
    desc = f"{media_kind.capitalize()} figure: {title}"
    if caption:
        desc = f"{desc}\n{caption}"
    return Slide(
        n=n,
        kind="media",
        title=title,
        body=desc,
        spec={
            "media_kind": media_kind,
            "src": src,
            "caption": caption or title,
            "size_bytes": size_bytes,
            "elements": [{"id": eid, "tag": media_kind, "label": title[:120]}],
        },
    )


def parse(data: bytes, name: str = "figure.png") -> Deck:
    if not data:
        raise IngestError(f"{name}: media file is empty")
    media_kind, _ = classify_media_ext(name)
    stem = PurePath(name).stem.replace("_", " ").replace("-", " ").strip() or "Media Unit"
    blob_name = media_blob_filename(name, data)
    unit = build_media_unit(
        1,
        title=stem,
        media_kind=media_kind,
        src=f"__LECTERN_MEDIA__/{blob_name}",
        caption=f"Uploaded {media_kind}: {name}",
        size_bytes=len(data),
    )
    return Deck(title=stem, source="media", slides=[unit])
