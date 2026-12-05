"""Bidirectional Nabla-compatible epistemic Ledger for Lectern workspaces.

Stores front-face ``Emission`` events, participant Luhmannian ``Reference`` cuts (``[accepted |
rejected]``) and substrate ``Pointer`` edges per deck, chained with BLAKE2b digests. Imported
Nabla dossier slices and local Lectern comprehension verdicts share one table so ``Ask`` can cite
``[ledger:<event_id>]``, ``DNA`` can link to ledger events, and local verdicts can export as JSONL
or sync back to Nabla over HTTP/MCP.
"""

from __future__ import annotations

import hashlib
import json
import time
import uuid
from typing import Any, Literal

from pydantic import BaseModel, Field

from lectern.files import FileError
from lectern.graph.state import Block
from lectern.http import Http
from lectern.models import Deck
from lectern.search import bm25
from lectern.store import Store

Acceptance = Literal["accepted", "rejected", "pending"]
VerdictStatus = Literal["accepted", "rejected", "mastered", "bridge_needed"]
Origin = Literal["imported", "lectern"]
GENESIS = "0" * 32
SCHEMA = """
CREATE TABLE IF NOT EXISTS ledger_events (
  deck_id INTEGER NOT NULL, seq INTEGER NOT NULL, event_id TEXT NOT NULL,
  origin TEXT NOT NULL, prev_hash TEXT NOT NULL, hash TEXT NOT NULL,
  synced_at REAL, data TEXT NOT NULL,
  PRIMARY KEY (deck_id, seq), UNIQUE (deck_id, event_id));
CREATE TABLE IF NOT EXISTS ledger_links (
  deck_id INTEGER NOT NULL, event_id TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL);
"""


class ReferenceCut(BaseModel):
    ref_id: str | None = None
    target_event: str | None = None
    target_ref: str | None = None
    ord: int = 1
    taken_as: str = "evidence"
    acceptance: Acceptance = "accepted"
    cut_info: str = ""
    cut_basis: str = ""


class LedgerPointer(BaseModel):
    rel: str = "in_context"
    to: str


class LedgerEventIn(BaseModel):
    event_id: str | None = None
    hlc: str = ""
    emitter_id: str = "lectern"
    emitter_class: Literal["participant", "substrate"] = "participant"
    channel: str = "lectern-studio"
    declared_mode: Literal["action", "experience"] = "action"
    payload_type: str = "decision"
    title: str = Field(min_length=1, max_length=300)
    summary: str = Field(default="", max_length=10_000)
    scope_slides: list[int] = Field(default_factory=list)
    element_id: str | None = Field(default=None, max_length=200)
    refs: list[ReferenceCut] = Field(default_factory=list)
    pointers: list[LedgerPointer] = Field(default_factory=list)
    meta: dict[str, Any] = Field(default_factory=dict)


class LedgerEvent(LedgerEventIn):
    event_id: str
    deck_id: int
    seq: int
    origin: Origin = "lectern"
    slide_ids: list[str] = Field(default_factory=list)
    prev_hash: str
    hash: str
    created_at: float
    synced_at: float | None = None


class VerdictIn(BaseModel):
    status: VerdictStatus
    title: str = Field(min_length=1, max_length=300)
    rationale: str = Field(default="", max_length=5_000)
    slide: int | None = None
    element_id: str | None = Field(default=None, max_length=200)
    concept_ids: list[str] = Field(default_factory=list)
    target_event_id: str | None = Field(default=None, max_length=200)
    altitude: str | None = Field(default=None, max_length=20)
    author: str = Field(default="reviewer", max_length=120)


def _canonical_digest(prev_hash: str, core: dict[str, Any]) -> str:
    blob = json.dumps({"prev_hash": prev_hash, "core": core}, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.blake2b(blob, digest_size=16).hexdigest()


def _event_core(ev: dict[str, Any]) -> dict[str, Any]:
    keys = (
        "event_id",
        "hlc",
        "emitter_id",
        "emitter_class",
        "channel",
        "declared_mode",
        "payload_type",
        "title",
        "summary",
        "slide_ids",
        "element_id",
        "refs",
        "pointers",
        "meta",
    )
    return {k: ev.get(k) for k in keys}


class Ledger:
    """Append-only hash-chained ledger scoped per deck."""

    def __init__(self, store: Store, clock: Any = time.time) -> None:
        self.store, self.clock = store, clock
        with store.tx() as db:
            db.executescript(SCHEMA)

    def _deck(self, deck_id: int) -> Deck:
        deck = self.store.get_deck(deck_id)
        if deck is None:
            raise FileError(404, f"no deck {deck_id}")
        return deck

    def _with_numbers(self, deck: Deck, ev: LedgerEvent) -> LedgerEvent:
        by_ref = {deck.slide_ref(s): s.n for s in deck.slides}
        nums = [by_ref[r] for r in ev.slide_ids if r in by_ref]
        return ev.model_copy(update={"scope_slides": nums}) if ev.slide_ids else ev

    def add_event(self, deck_id: int, item: LedgerEventIn, origin: Origin = "lectern") -> LedgerEvent:
        deck = self._deck(deck_id)
        missing = [n for n in item.scope_slides if deck.slide(n) is None]
        if missing:
            raise FileError(422, f"deck {deck_id} has no slide(s) {missing}")
        slide_ids = [deck.slide_ref(s) for n in item.scope_slides if (s := deck.slide(n))]
        now = float(self.clock())
        eid = (item.event_id or f"ev_{uuid.uuid4().hex[:10]}").strip()
        hlc = item.hlc or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)) + "#0"
        with self.store.tx() as db:
            last = db.execute(
                "SELECT seq, hash FROM ledger_events WHERE deck_id = ? ORDER BY seq DESC LIMIT 1", (deck_id,)
            ).fetchone()
            seq = int(last["seq"]) + 1 if last else 1
            prev_hash = str(last["hash"]) if last else GENESIS
            exists = db.execute(
                "SELECT 1 FROM ledger_events WHERE deck_id = ? AND event_id = ?", (deck_id, eid)
            ).fetchone()
            if exists:
                eid = f"{eid}_{seq}"
            raw = item.model_dump() | {"event_id": eid, "hlc": hlc, "slide_ids": slide_ids}
            digest = _canonical_digest(prev_hash, _event_core(raw))
            ev = LedgerEvent(
                **raw,
                deck_id=deck_id,
                seq=seq,
                origin=origin,
                prev_hash=prev_hash,
                hash=digest,
                created_at=now,
            )
            db.execute(
                "INSERT INTO ledger_events (deck_id, seq, event_id, origin, prev_hash, hash, synced_at, data)"
                " VALUES (?, ?, ?, ?, ?, ?, NULL, ?)",
                (deck_id, seq, ev.event_id, origin, prev_hash, digest, ev.model_dump_json()),
            )
            for ref in ev.refs:
                if target := (ref.target_event or ref.target_ref):
                    db.execute(
                        "INSERT INTO ledger_links (deck_id, event_id, kind, target) VALUES (?, ?, 'ref', ?)",
                        (deck_id, ev.event_id, target),
                    )
            for ptr in ev.pointers:
                db.execute(
                    "INSERT INTO ledger_links (deck_id, event_id, kind, target) VALUES (?, ?, 'ptr', ?)",
                    (deck_id, ev.event_id, ptr.to),
                )
        return self._with_numbers(deck, ev)

    def add_batch(
        self, deck_id: int, items: list[dict[str, Any]], origin: Origin = "imported"
    ) -> list[LedgerEvent]:
        self._deck(deck_id)
        return [self.add_event(deck_id, LedgerEventIn.model_validate(raw), origin=origin) for raw in items]

    def record_verdict(self, deck_id: int, verdict: VerdictIn) -> LedgerEvent:
        acceptance: Acceptance = (
            "rejected"
            if verdict.status == "rejected"
            else ("pending" if verdict.status == "bridge_needed" else "accepted")
        )
        taken_as = "verification" if verdict.status in ("mastered", "accepted") else "critique"
        ref = ReferenceCut(
            ref_id=f"cut_{uuid.uuid4().hex[:8]}",
            target_event=verdict.target_event_id,
            ord=1,
            taken_as=taken_as,
            acceptance=acceptance,
            cut_info=verdict.title,
            cut_basis=verdict.rationale or verdict.status,
        )
        meta: dict[str, Any] = {"verdict_status": verdict.status}
        if verdict.concept_ids:
            meta["concept_ids"] = verdict.concept_ids
        if verdict.altitude:
            meta["altitude"] = verdict.altitude
        event_in = LedgerEventIn(
            emitter_id=verdict.author,
            emitter_class="participant",
            channel="lectern-review",
            declared_mode="action",
            payload_type="comprehension_verdict",
            title=verdict.title,
            summary=verdict.rationale,
            scope_slides=[verdict.slide] if verdict.slide is not None else [],
            element_id=verdict.element_id,
            refs=[ref],
            meta=meta,
        )
        return self.add_event(deck_id, event_in, origin="lectern")

    def list_events(
        self,
        deck_id: int,
        slide: int | None = None,
        mode: str | None = None,
        acceptance: str | None = None,
    ) -> list[LedgerEvent]:
        deck = self._deck(deck_id)
        with self.store.tx() as db:
            rows = db.execute(
                "SELECT data, synced_at FROM ledger_events WHERE deck_id = ? ORDER BY seq", (deck_id,)
            ).fetchall()
        out: list[LedgerEvent] = []
        for row in rows:
            ev = self._with_numbers(deck, LedgerEvent.model_validate_json(row["data"]))
            if row["synced_at"] is not None:
                ev = ev.model_copy(update={"synced_at": float(row["synced_at"])})
            if slide is not None and ev.scope_slides and slide not in ev.scope_slides:
                continue
            if mode and ev.declared_mode != mode:
                continue
            if acceptance and not any(r.acceptance == acceptance for r in ev.refs):
                continue
            out.append(ev)
        return out

    def verify_chain(self, deck_id: int) -> dict[str, Any]:
        self._deck(deck_id)
        with self.store.tx() as db:
            rows = db.execute(
                "SELECT seq, origin, prev_hash, hash, data FROM ledger_events WHERE deck_id = ? ORDER BY seq",
                (deck_id,),
            ).fetchall()
        prev = GENESIS
        valid = True
        imported_count = 0
        local_count = 0
        for r in rows:
            if r["origin"] == "imported":
                imported_count += 1
            else:
                local_count += 1
            raw = json.loads(r["data"])
            expected = _canonical_digest(prev, _event_core(raw))
            if r["prev_hash"] != prev or r["hash"] != expected:
                valid = False
            prev = str(r["hash"])
        return {
            "valid": valid,
            "count": len(rows),
            "imported_count": imported_count,
            "local_count": local_count,
            "head_hash": prev if rows else None,
        }

    def search_blocks(self, deck: Deck, slide: int | None, question: str, k: int = 4) -> list[Block]:
        """BM25 search over ledger events, boosting explicit decisions and comprehension verdicts."""
        events = self.list_events(deck.id or 0, slide=slide)
        if not events:
            return []
        docs: list[tuple[Block, float]] = []
        for ev in events:
            cuts = "; ".join(
                f"{r.acceptance} ({r.taken_as}): {r.cut_info} — {r.cut_basis}".strip(" —") for r in ev.refs
            )
            text = "\n".join(
                p for p in (f"[{ev.payload_type} · {ev.declared_mode}] {ev.title}", ev.summary, cuts) if p
            )
            boost = (
                1.35 if ev.payload_type in ("decision", "comprehension_verdict", "verdict", "report") else 1.0
            )
            docs.append((Block(f"ledger:{ev.event_id}", text), boost))
        scores = bm25(question, [b.text for b, _ in docs])
        ranked = sorted(range(len(docs)), key=lambda i: (-scores[i] * docs[i][1], i))
        return [docs[i][0] for i in ranked[:k] if scores[i] > 0]

    def export_jsonl(self, deck_id: int) -> str:
        events = self.list_events(deck_id)
        return "".join(ev.model_dump_json() + "\n" for ev in events)

    def sync_to_nabla(
        self, deck_id: int, http: Http, sync_url: str | None = None, token: str | None = None
    ) -> dict[str, Any]:
        deck = self._deck(deck_id)
        meta = deck.meta or {}
        url = (sync_url or str(meta.get("sync_url") or "")).strip()
        if not url:
            raise FileError(422, "no Nabla sync_url configured on this workspace or request")
        pending = [e for e in self.list_events(deck_id) if e.origin == "lectern" and e.synced_at is None]
        if not pending:
            return {"synced_count": 0, "url": url, "remote": None}
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        payload = {
            "deck_id": deck_id,
            "deck_title": deck.title,
            "nabla_stream": meta.get("nabla_stream") or f"scope:lectern:deck_{deck_id}",
            "state_digest": meta.get("state_digest"),
            "events": [e.model_dump() for e in pending],
        }
        remote = http.post_json(url, payload, headers, timeout=15.0)
        now = float(self.clock())
        with self.store.tx() as db:
            db.executemany(
                "UPDATE ledger_events SET synced_at = ? WHERE deck_id = ? AND event_id = ?",
                [(now, deck_id, e.event_id) for e in pending],
            )
        return {"synced_count": len(pending), "url": url, "remote": remote}
