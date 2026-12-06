"""Catalog mutations, AI metadata reanalysis, telemetry and revision history mixin."""

from __future__ import annotations

import json
import re
import time
from collections.abc import Sequence
from typing import Any

from lectern.catalog.detect_formats import infer_deck_taxonomy
from lectern.files import FileError
from lectern.graph.state import Block
from lectern.manage import Manager
from lectern.models import Slide
from lectern.providers.base import Provider
from lectern.store import Store, dumps, loads


class CatalogMutationsMixin:
    """Metadata updates, bulk operations, AI reanalysis, telemetry & slide revision history."""

    store: Store

    def sync_deck(self, deck_id: int, *, touch_updated: bool = False) -> dict[str, Any] | None:
        raise NotImplementedError

    def get_item(self, deck_id: int) -> dict[str, Any] | None:
        raise NotImplementedError

    def _verdicts_for(self, deck_id: int) -> list[dict[str, Any]]:
        raise NotImplementedError

    def update_meta(self, deck_id: int, patch: dict[str, Any]) -> dict[str, Any]:
        if self.store.get_deck(deck_id) is None:
            raise FileError(404, f"no deck {deck_id}")
        self.sync_deck(deck_id)
        now = time.time()
        with self.store.tx() as db:
            cur = db.execute("SELECT * FROM deck_catalog WHERE deck_id = ?", (deck_id,)).fetchone()
            assert cur is not None
            cat = str(patch.get("category") or cur["category"]).strip()[:120]
            topics = (
                [str(t).strip().lower()[:48] for t in patch["topics"] if str(t).strip()]
                if isinstance(patch.get("topics"), list)
                else json.loads(cur["topics_json"] or "[]")
            )
            summary = (
                str(patch["summary"]).strip()[:600]
                if "summary" in patch and patch["summary"] is not None
                else str(cur["summary"])
            )
            pinned = int(bool(patch["pinned"])) if "pinned" in patch else int(cur["pinned"])
            lc = str(patch.get("lifecycle") or cur["lifecycle"]).lower()
            if lc not in ("active", "archived", "trashed"):
                raise FileError(422, f"invalid lifecycle {lc!r}")
            has_tax = any(k in patch for k in ("category", "topics", "summary"))
            locked = 1 if has_tax else int(cur["category_locked"])
            db.execute(
                "UPDATE deck_catalog SET category = ?, topics_json = ?, summary = ?, pinned = ?,"
                " lifecycle = ?, category_locked = ?, updated_at = ? WHERE deck_id = ?",
                (cat, json.dumps(topics[:12]), summary, pinned, lc, locked, now, deck_id),
            )
            if "folder" in patch:
                folder = str(patch["folder"]).strip()[:200] or None
                db.execute("UPDATE decks SET folder = ? WHERE id = ?", (folder, deck_id))
        item = self.get_item(deck_id)
        assert item is not None
        return item

    def reanalyze_deck(self, deck_id: int, provider: Provider | None = None) -> dict[str, Any]:
        """AI-assisted (with deterministic fallback) reanalysis of category, topics and summary."""
        deck = self.store.get_deck(deck_id)
        if deck is None:
            raise FileError(404, f"no deck {deck_id}")
        self.sync_deck(deck_id)
        item = self.get_item(deck_id)
        assert item is not None
        verdicts = self._verdicts_for(deck_id)
        proposed = infer_deck_taxonomy(deck, item["formats"], verdicts)

        if provider is not None and provider.name != "fake":
            blocks = [
                Block(id=f"slide:{s.n}:body", text=f"({s.kind}) {s.title}: {s.body[:200]}")
                for s in deck.slides[:12]
            ]
            question = (
                f"Workspace '{deck.title}' has formats={item['formats']}, mastery={item['mastery_pct']}%, "
                f"verdicts={len(verdicts)}. Return ONLY JSON: "
                '{"category": "...", "topics": ["t1","t2"], "summary": "..."}'
            )
            try:
                ans_text = provider.complete(
                    "Return strict JSON classifying academic/engineering decks.",
                    blocks,
                    question,
                )
                if m := re.search(r"\{[\s\S]+\}", ans_text):
                    parsed = json.loads(m.group(0))
                    if isinstance(parsed.get("category"), str) and parsed["category"].strip():
                        proposed["category"] = parsed["category"].strip()[:100]
                    if isinstance(parsed.get("topics"), list) and parsed["topics"]:
                        proposed["topics"] = [
                            str(t).strip().lower()[:40] for t in parsed["topics"][:8] if str(t).strip()
                        ]
                    if isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
                        proposed["summary"] = parsed["summary"].strip()[:500]
            except Exception:
                pass

        now = time.time()
        with self.store.tx() as db:
            db.execute(
                "UPDATE deck_catalog SET category = ?, topics_json = ?, summary = ?,"
                " category_locked = 1, reanalyzed_at = ?, updated_at = ? WHERE deck_id = ?",
                (
                    proposed["category"],
                    json.dumps(proposed["topics"]),
                    proposed["summary"],
                    now,
                    now,
                    deck_id,
                ),
            )
        refreshed = self.get_item(deck_id)
        assert refreshed is not None
        return refreshed

    def bulk_mutate(
        self,
        deck_ids: Sequence[int],
        action: str,
        payload: dict[str, Any],
        *,
        manage: Manager,
        provider: Provider | None = None,
    ) -> dict[str, Any]:
        """Execute a bulk lifecycle, taxonomy or reanalysis action across selected decks."""
        clean_ids = list(dict.fromkeys(int(i) for i in deck_ids))
        affected = 0
        for did in clean_ids:
            deck = self.store.get_deck(did)
            if deck is None:
                continue
            if action == "prune_permanent":
                manage.delete_deck(deck)
                affected += 1
                continue
            self.sync_deck(did)
            if action == "archive":
                self.update_meta(did, {"lifecycle": "archived"})
            elif action in ("unarchive", "restore"):
                self.update_meta(did, {"lifecycle": "active"})
            elif action == "trash":
                self.update_meta(did, {"lifecycle": "trashed", "pinned": False})
            elif action in ("pin", "unpin"):
                self.update_meta(did, {"pinned": action == "pin"})
            elif action == "set_category":
                self.update_meta(did, {"category": str(payload.get("category") or "Uncategorized")})
            elif action == "add_topics":
                cur = self.get_item(did) or {"topics": []}
                merged = list(dict.fromkeys([*cur["topics"], *(payload.get("topics") or [])]))
                self.update_meta(did, {"topics": merged})
            elif action == "replace_topics":
                self.update_meta(did, {"topics": payload.get("topics") or []})
            elif action == "move_folder":
                self.update_meta(did, {"folder": payload.get("folder") or ""})
            elif action == "reanalyze":
                self.reanalyze_deck(did, provider=provider)
            else:
                raise FileError(422, f"unsupported bulk action {action!r}")
            affected += 1
        return {"action": action, "affected": affected}

    def record_telemetry(self, deck_id: int, *, kind: str = "view", seconds: float = 0.0) -> dict[str, Any]:
        """O(1) single-statement telemetry counter update (no slide/vector re-indexing on hot reads)."""
        now = time.time()
        add_views = 1 if kind == "view" else 0
        add_sec = max(0.0, min(600.0, float(seconds)))
        with self.store.tx() as db:
            cur = db.execute(
                "UPDATE deck_catalog SET view_count = view_count + ?,"
                " study_seconds = study_seconds + ?, last_viewed_at = ? WHERE deck_id = ?",
                (add_views, add_sec, now, deck_id),
            )
            updated = cur.rowcount
        if not updated:
            if self.store.get_deck(deck_id) is None:
                raise FileError(404, f"no deck {deck_id}")
            self.sync_deck(deck_id)
            with self.store.tx() as db:
                db.execute(
                    "UPDATE deck_catalog SET view_count = view_count + ?,"
                    " study_seconds = study_seconds + ?, last_viewed_at = ? WHERE deck_id = ?",
                    (add_views, add_sec, now, deck_id),
                )
        item = self.get_item(deck_id)
        assert item is not None
        return item

    def record_revision(
        self,
        deck_id: int,
        slide: Slide,
        action: str,
        *,
        author: str = "",
        summary: str = "",
    ) -> int:
        self.sync_deck(deck_id, touch_updated=True)
        now = time.time()
        with self.store.tx() as db:
            cur = db.execute(
                "INSERT INTO slide_revisions (deck_id, slide_n, action, author, summary,"
                " kind, title, body, notes, spec_json, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    deck_id,
                    slide.n,
                    action,
                    author[:120],
                    summary[:240] or f"{action} unit {slide.n}",
                    slide.kind,
                    slide.title,
                    slide.body,
                    slide.notes,
                    dumps(slide.spec),
                    now,
                ),
            )
            rev_id = int(cur.lastrowid or 0)
            db.execute(
                "UPDATE deck_catalog SET edit_count = edit_count + 1, updated_at = ? WHERE deck_id = ?",
                (now, deck_id),
            )
        return rev_id

    def list_revisions(self, deck_id: int, *, limit: int = 50) -> list[dict[str, Any]]:
        if self.store.get_deck(deck_id) is None:
            raise FileError(404, f"no deck {deck_id}")
        with self.store.tx() as db:
            rows = db.execute(
                "SELECT * FROM slide_revisions WHERE deck_id = ? ORDER BY id DESC LIMIT ?",
                (deck_id, limit),
            ).fetchall()
        return [
            {
                "id": int(r["id"]),
                "deck_id": int(r["deck_id"]),
                "slide_n": int(r["slide_n"]),
                "action": str(r["action"]),
                "author": str(r["author"]),
                "summary": str(r["summary"]),
                "kind": str(r["kind"]),
                "title": str(r["title"]),
                "created_at": float(r["created_at"]),
            }
            for r in rows
        ]

    def restore_revision(self, deck_id: int, rev_id: int, manage: Manager, *, author: str = "") -> Slide:
        deck = self.store.get_deck(deck_id)
        if deck is None:
            raise FileError(404, f"no deck {deck_id}")
        with self.store.tx() as db:
            row = db.execute(
                "SELECT * FROM slide_revisions WHERE id = ? AND deck_id = ?", (rev_id, deck_id)
            ).fetchone()
        if row is None:
            raise FileError(404, f"no revision {rev_id}")
        n = int(row["slide_n"])
        if deck.slide(n) is None:
            raise FileError(404, f"deck {deck_id} no longer has unit {n}")
        patch = {
            "kind": row["kind"],
            "title": row["title"],
            "body": row["body"],
            "notes": row["notes"],
            "spec": loads(row["spec_json"]),
        }
        manage.update(deck, n, patch)
        updated_deck = self.store.get_deck(deck_id)
        assert updated_deck is not None
        restored = updated_deck.slide(n)
        assert restored is not None
        self.record_revision(deck_id, restored, "restore", author=author, summary=f"Restored #{rev_id}")
        return restored
