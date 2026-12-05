"""REST routes for a workspace's epistemic Ledger (thin: every call goes through ``Hub``).

GET  /decks/{d}/ledger              ?slide=&mode=&acceptance= → {meta, chain, events}
POST /decks/{d}/ledger/events       append a LedgerEventIn
POST /decks/{d}/ledger/verdicts     record a human/AI comprehension or review VerdictIn
GET  /decks/{d}/ledger/export       Nabla-compatible JSONL stream
POST /decks/{d}/ledger/sync         push unsynced local verdicts/events to Nabla
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel

from lectern.hub import Hub
from lectern.ledger import LedgerEvent, LedgerEventIn, VerdictIn


class SyncBody(BaseModel):
    sync_url: str | None = None
    token: str | None = None


def add_ledger_routes(app: FastAPI, hub: Hub) -> None:
    @app.get("/decks/{deck_id}/ledger")
    def get_ledger(
        deck_id: int,
        slide: int | None = None,
        mode: str | None = None,
        acceptance: str | None = None,
    ) -> dict[str, Any]:
        return hub.get_ledger(deck_id, slide=slide, mode=mode, acceptance=acceptance)

    @app.post("/decks/{deck_id}/ledger/events", status_code=201)
    def add_event(deck_id: int, body: LedgerEventIn) -> LedgerEvent:
        return hub.add_ledger_event(deck_id, body)

    @app.post("/decks/{deck_id}/ledger/verdicts", status_code=201)
    def add_verdict(deck_id: int, body: VerdictIn) -> LedgerEvent:
        return hub.record_ledger_verdict(deck_id, body)

    @app.get("/decks/{deck_id}/ledger/export")
    def export_ledger(deck_id: int) -> PlainTextResponse:
        return PlainTextResponse(hub.export_ledger(deck_id), media_type="application/jsonl")

    @app.post("/decks/{deck_id}/ledger/sync")
    def sync_ledger(deck_id: int, body: SyncBody) -> dict[str, Any]:
        return hub.sync_ledger(deck_id, sync_url=body.sync_url, token=body.token)
