"""REST endpoints for the 10k-deck library navigator, hybrid unit search, bulk ops & history."""

from __future__ import annotations

import os
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from lectern.guard import RateLimiter, client_ip
from lectern.hub import Hub

LifecycleFilter = Literal["active", "archived", "trashed", "all"]


class CatalogPatch(BaseModel):
    category: str | None = Field(default=None, max_length=120)
    topics: list[str] | None = None
    summary: str | None = Field(default=None, max_length=600)
    pinned: bool | None = None
    lifecycle: Literal["active", "archived", "trashed"] | None = None
    folder: str | None = Field(default=None, max_length=200)


class BulkRequest(BaseModel):
    deck_ids: list[int] = Field(min_length=1, max_length=500)
    action: Literal[
        "archive",
        "unarchive",
        "trash",
        "restore",
        "prune_permanent",
        "pin",
        "unpin",
        "set_category",
        "add_topics",
        "replace_topics",
        "move_folder",
        "reanalyze",
    ]
    category: str | None = None
    topics: list[str] | None = None
    folder: str | None = None


class TelemetryBody(BaseModel):
    kind: Literal["view", "study"] = "view"
    seconds: float = Field(default=0.0, ge=0.0, le=600.0)


def _actor_email(request: Request) -> str:
    user = getattr(request.state, "user", None)
    return str(getattr(user, "email", "") or "")


def add_catalog_routes(app: FastAPI, hub: Hub) -> None:
    telemetry_limiter = RateLimiter(180)

    @app.get("/decks/catalog")
    def get_catalog(
        request: Request,
        q: str = "",
        category: str = "",
        topic: str = "",
        format: str = "",
        source: str = "",
        readiness: str = "",
        lifecycle: LifecycleFilter = "active",
        pinned: bool = False,
        sort: str = "recent",
        page: int = 1,
        page_size: int = 24,
    ) -> dict[str, Any]:
        if page < 1 or not (1 <= page_size <= 200):
            raise HTTPException(422, "page >= 1 and 1 <= page_size <= 200 required")
        visitor = getattr(request.state, "user", None) is None and bool(getattr(app.state, "auth_on", False))
        return hub.catalog.query_catalog(
            q=q,
            category=category,
            topic=topic,
            format_tag=format,
            source=source,
            readiness=readiness,
            lifecycle="active" if visitor else lifecycle,
            pinned_only=pinned,
            sort=sort,
            page=page,
            page_size=page_size,
            public_only=visitor,
        )

    @app.get("/decks/units/search")
    @app.get("/search/units")
    def search_units(
        request: Request,
        q: str = "",
        format: str = "",
        category: str = "",
        readiness: str = "",
        limit: int = 30,
    ) -> dict[str, Any]:
        clamped = max(1, min(100, limit))
        visitor = getattr(request.state, "user", None) is None and bool(getattr(app.state, "auth_on", False))
        return hub.catalog.search_units(
            q,
            format_tag=format,
            category=category,
            readiness=readiness,
            limit=clamped,
            public_only=visitor,
        )

    @app.post("/decks/bulk")
    def bulk_decks(body: BulkRequest) -> dict[str, Any]:
        return hub.catalog.bulk_mutate(
            body.deck_ids,
            body.action,
            body.model_dump(exclude={"deck_ids", "action"}, exclude_none=True),
            manage=hub.manage,
            provider=hub.jobs.provider,
        )

    @app.patch("/decks/{deck_id}/catalog")
    def patch_deck_catalog(deck_id: int, body: CatalogPatch) -> dict[str, Any]:
        return hub.catalog.update_meta(deck_id, body.model_dump(exclude_none=True))

    @app.post("/decks/{deck_id}/reanalyze")
    def reanalyze_deck(deck_id: int) -> dict[str, Any]:
        return hub.catalog.reanalyze_deck(deck_id, provider=hub.jobs.provider)

    @app.post("/decks/{deck_id}/telemetry")
    def record_telemetry(deck_id: int, body: TelemetryBody, request: Request) -> dict[str, Any]:
        if not telemetry_limiter.allow(f"{deck_id}:{client_ip(request, os.environ)}"):
            item = hub.catalog.get_item(deck_id)
            if item is not None:
                return item
        return hub.catalog.record_telemetry(deck_id, kind=body.kind, seconds=body.seconds)

    @app.get("/decks/{deck_id}/history")
    def get_deck_history(deck_id: int) -> dict[str, Any]:
        item = hub.catalog.sync_deck(deck_id)
        return {
            "stats": item,
            "revisions": hub.catalog.list_revisions(deck_id),
        }

    @app.post("/decks/{deck_id}/revisions/{rev_id}/restore")
    def restore_deck_revision(deck_id: int, rev_id: int, request: Request) -> dict[str, Any]:
        slide = hub.catalog.restore_revision(deck_id, rev_id, hub.manage, author=_actor_email(request))
        return hub.slide_info(hub.deck(deck_id), slide.n)
