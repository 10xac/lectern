"""One facade over the file registry, folder decks, DNA and jobs. The parity rule: REST
(``dna/routes.py``), MCP (``mcp_server.py``) and the CLI call these methods and nothing else, so
anything one surface can do, the others can do too.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from typing import Any, Literal

from lectern import folders, service
from lectern.catalog import CatalogService
from lectern.dna import DNA, Influence, InfluenceIn, InfluencePatch, Via
from lectern.dna import graph as dna_graph
from lectern.files import FileError, Files, Mode, Reconciled, StoredFile
from lectern.ingest import media_unit, nabla_dossier, pptx_html
from lectern.ingest.html_artifact import element_ids
from lectern.jobs.manager import JobManager
from lectern.ledger import Ledger, LedgerEvent, LedgerEventIn, VerdictIn
from lectern.manage import Manager
from lectern.models import Deck, IngestError, Job
from lectern.oauth import OAuth
from lectern.settings import Settings
from lectern.store import Store
from lectern.users import Users

log = logging.getLogger("lectern")


class Hub:
    def __init__(
        self,
        store: Store,
        files: Files,
        dna: DNA,
        jobs: JobManager,
        users: Users,
        settings: Settings,
        oauth: OAuth,
        ledger: Ledger | None = None,
        catalog: CatalogService | None = None,
    ) -> None:
        self.store, self.files, self.dna, self.jobs = store, files, dna, jobs
        self.users, self.settings, self.oauth = users, settings, oauth
        self.ledger = ledger or Ledger(store)
        self.catalog = catalog or CatalogService(store)
        self.manage = Manager(store, files)

    # decks and slides ---------------------------------------------------------------------------

    def deck(self, deck_id: int, n: int | None = None) -> Deck:
        deck = self.store.get_deck(deck_id)
        if deck is None:
            raise FileError(404, f"no deck {deck_id}")
        if n is not None and deck.slide(n) is None:
            raise FileError(404, f"deck {deck_id} has no slide {n}")
        return deck

    def list_decks(self) -> list[dict[str, Any]]:
        return [{"id": d.id, "title": d.title, "source": d.source} for d in self.store.list_decks()]

    def slide_info(self, deck: Deck, n: int) -> dict[str, Any]:
        """A slide/unit with what an AI needs to target it: its lasting id, file path and element ids."""
        slide = deck.slide(n)
        assert slide is not None
        path = self.files.by_id(slide.file_id).path if slide.file_id else None
        spec_els = (
            [e for e in slide.spec.get("elements", []) if isinstance(e, dict) and e.get("id")]
            if isinstance(slide.spec, dict) and isinstance(slide.spec.get("elements"), list)
            else []
        )
        seen: dict[str, dict[str, Any]] = {}
        for item in [*element_ids(slide.html), *spec_els]:
            seen.setdefault(str(item["id"]), item)
        return slide.model_dump() | {
            "ref": deck.slide_ref(slide),
            "path": path,
            "elements": list(seen.values()),
        }

    def get_deck(self, deck_id: int) -> dict[str, Any]:
        deck = self.deck(deck_id)
        return deck.model_dump(exclude={"slides"}) | {
            "slides": [self.slide_info(deck, s.n) for s in deck.slides]
        }

    def create_deck(self, name: str, data: bytes) -> Deck:
        """Upload a whole deck (HTML, pptx, Slides JSON or Nabla dossier); keeps its original."""
        run = service.run_ingest(self.store, name, data)
        deck_id = run.state.deck_id
        if deck_id is None:
            raise FileError(422, run.outcome or "refused")
        try:  # all or nothing: a deck whose original could not be stored is removed again
            folders.register_upload(self.store, self.files, deck_id, name, data)
            source = self.deck(deck_id).source
            if source == "pptx":
                self._draw_pptx(deck_id, data)
            elif source == "media":
                self._store_media_unit(deck_id, name, data)
            elif source == "dossier":
                self._import_dossier_dna(deck_id, data)
            self.catalog.sync_deck(deck_id)
        except Exception:
            try:
                self.manage.delete_deck(self.deck(deck_id))
            except FileError:
                self.store.delete_deck(deck_id)
            raise
        return self.deck(deck_id)

    def _import_dossier_dna(self, deck_id: int, data: bytes) -> None:
        """Record a Nabla dossier's embedded influences and ledger events into the deck."""
        try:
            items = nabla_dossier.dossier_influences(data)
            events = nabla_dossier.dossier_ledger(data)
        except IngestError as exc:
            raise FileError(422, str(exc)) from exc
        for item in items:
            self.dna.add(deck_id, item, via="api")
        if events:
            self.ledger.add_batch(deck_id, events, origin="imported")

    def _store_media_unit(self, deck_id: int, name: str, data: bytes) -> None:
        """Persist standalone image/video/audio bytes under ``/media/<deck>/<hash>.<ext>``."""
        blob_name = media_unit.media_blob_filename(name, data)
        self.files.put(f"uploads/{deck_id}/media/{blob_name}", data, role="reference", deck_id=deck_id)
        deck = self.deck(deck_id)
        url = f"/media/{deck_id}/{blob_name}"
        slides = [
            s.model_copy(
                update={
                    "spec": (s.spec or {})
                    | {
                        "src": str((s.spec or {}).get("src") or "").replace(
                            "__LECTERN_MEDIA__/" + blob_name, url
                        )
                    }
                }
            )
            for s in deck.slides
        ]
        self.store.replace_slides(deck_id, slides, deck.outline)

    def _draw_pptx(self, deck_id: int, data: bytes) -> None:
        """Give a PowerPoint deck's slides their look (shapes, text, pictures as files)."""
        try:
            pages, media = pptx_html.render(data)
        except Exception:
            log.warning("could not draw deck %s; showing its slides as text", deck_id, exc_info=True)
            return
        for name, blob in media.items():
            self.files.put(f"uploads/{deck_id}/media/{name}", blob, role="reference", deck_id=deck_id)
        deck = self.deck(deck_id)
        url = f"/media/{deck_id}/"
        slides = [
            s.model_copy(update={"html": page.replace(pptx_html.MEDIA, url)})
            for s, page in zip(deck.slides, pages, strict=False)
        ]
        self.store.replace_slides(deck_id, slides, deck.outline)

    def put_slide(
        self, path: str, content: bytes, mode: Mode = "upsert", meta: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        deck, file = folders.put_slide(self.store, self.files, path, content, mode, meta)
        assert deck.id is not None
        self.catalog.sync_deck(deck.id, touch_updated=True)
        slide = next(s for s in deck.slides if s.file_id == file.id)
        return {"deck_id": deck.id, "slide": self.slide_info(deck, slide.n), "file": file.model_dump()}

    # managing decks and slides (``manage.py``) ----------------------------------------------------

    def rename_deck(self, deck_id: int, title: str) -> dict[str, Any]:
        self.deck(deck_id)
        if not title.strip():
            raise FileError(422, "a deck needs a title")
        self.store.rename_deck(deck_id, title.strip()[:300])
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.get_deck(deck_id)

    def delete_deck(self, deck_id: int) -> None:
        self.manage.delete_deck(self.deck(deck_id))

    def update_slide(self, deck_id: int, n: int, patch: dict[str, Any]) -> dict[str, Any]:
        """A slide's title, body, notes or html. A folder deck's slide changes its file."""
        before = self.deck(deck_id, n).slide(n)
        if before is not None:
            self.catalog.record_revision(deck_id, before, "edit", summary=f"Before editing unit {n}")
        self.manage.update(self.deck(deck_id, n), n, patch)
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.slide_info(self.deck(deck_id), n)

    def insert_slide(self, deck_id: int, at: int | None, fields: dict[str, Any]) -> dict[str, Any]:
        n = self._restructure(deck_id, lambda deck: self.manage.insert(deck, at, fields))
        created = self.deck(deck_id).slide(n)
        if created is not None:
            self.catalog.record_revision(deck_id, created, "create", summary=f"Inserted unit {n}")
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.slide_info(self.deck(deck_id), n)

    def duplicate_slide(self, deck_id: int, n: int) -> dict[str, Any]:
        like = self.deck(deck_id, n).slide(n)
        new = self._restructure(deck_id, lambda deck: self.manage.insert(deck, n + 1, {}, like))
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.slide_info(self.deck(deck_id), new)

    def move_slide(self, deck_id: int, n: int, to: int) -> dict[str, Any]:
        self.deck(deck_id, n)
        self._restructure(deck_id, lambda deck: self.manage.move(deck, n, to))
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.get_deck(deck_id)

    def delete_slide(self, deck_id: int, n: int) -> dict[str, Any]:
        old = self.deck(deck_id, n).slide(n)
        if old is not None:
            self.catalog.record_revision(deck_id, old, "delete", summary=f"Deleted unit {n}")
        self._restructure(deck_id, lambda deck: self.manage.delete(deck, n))
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return self.get_deck(deck_id)

    def _restructure(self, deck_id: int, change: Callable[[Deck], Any]) -> Any:
        """Run ``change`` and move each slide's chat thread to the slide's new number."""
        before = self.deck(deck_id)
        refs = {before.slide_ref(s): s.n for s in before.slides}
        result = change(before)
        after = self.deck(deck_id)
        now = {after.slide_ref(s): s.n for s in after.slides}
        self.store.remap_slides(deck_id, {n: now.get(ref) for ref, n in refs.items()})
        return result

    def read_slide(self, path: str) -> dict[str, Any]:
        """A slide file's content, metadata and DNA trace (a folder deck's slide)."""
        file, data = self.files.read(path)
        out: dict[str, Any] = {"file": file.model_dump(), "content": data.decode("utf-8", errors="replace")}
        if file.deck_id is not None:
            deck = self.deck(file.deck_id)
            slide = next((s for s in deck.slides if s.file_id == file.id), None)
            if slide is not None:
                out |= {"deck_id": deck.id, "n": slide.n, "dna": dna_graph.text(self.dna, deck, slide.n)}
        return out

    # files --------------------------------------------------------------------------------------

    def put_file(
        self, path: str, data: bytes, mode: Mode = "upsert", deck_id: int | None = None
    ) -> StoredFile:
        """A reference file (image, PDF, text) or any other blob; slides go through ``put_slide``."""
        return self.files.put(path, data, mode=mode, deck_id=deck_id)

    def upload_reference(self, deck_id: int, name: str, data: bytes) -> StoredFile:
        self.deck(deck_id)
        return self.files.put(f"refs/{deck_id}/{name}", data, deck_id=deck_id)

    def update_meta(self, path: str, patch: dict[str, Any]) -> StoredFile:
        file = self.files.update_meta(path, patch)
        folders.refresh(self.store, self.files, file)
        return file

    def move(self, src: str, dst: str) -> StoredFile:
        file = self.files.move(src, dst)
        folders.refresh(self.store, self.files, file)
        return file

    def delete(self, path: str, purge: bool = False) -> StoredFile:
        file = self.files.delete(path, purge)
        folders.refresh(self.store, self.files, file)
        return file

    def reconcile(self) -> Reconciled:
        found = self.files.reconcile()
        for deck_id in {f.deck_id for f in found.missing if f.role == "slide" and f.deck_id is not None}:
            folders.rebuild(self.store, self.files, deck_id)
        return found

    def relink(self, file_id: str, path: str) -> StoredFile:
        file = self.files.relink(file_id, path)
        folders.refresh(self.store, self.files, file)
        return file

    def forget(self, file_id: str) -> None:
        """Delete a missing file's metadata for good (the UI's "Delete metadata")."""
        self.files.purge(file_id)

    # DNA ----------------------------------------------------------------------------------------

    def add_influence(self, deck_id: int, data: InfluenceIn, via: Via) -> Influence:
        return self.dna.add(deck_id, data, via)

    def add_influences(self, deck_id: int, items: list[InfluenceIn], via: Via) -> list[Influence]:
        """A batch, all or nothing: every item is checked before any is stored."""
        deck = self.deck(deck_id)
        for item in items:
            self.dna._resolve(deck, item)
        return [self.dna.add(deck_id, item, via) for item in items]

    def get_dna(
        self, deck_id: int, n: int | None = None, fmt: Literal["graph", "text"] = "graph"
    ) -> dict[str, Any]:
        deck = self.deck(deck_id, n)
        if fmt == "text":
            return {"text": dna_graph.text(self.dna, deck, n)}
        return dna_graph.graph(self.dna, deck, n)

    def update_influence(self, deck_id: int, influence_id: str, patch: InfluencePatch) -> Influence:
        return self.dna.update(deck_id, influence_id, patch)

    # jobs ---------------------------------------------------------------------------------------

    def ask(self, deck_id: int, n: int | None, question: str, viewer: str = "") -> Job:
        """Start a job (needs a running event loop); poll ``get_job`` or stream its events."""
        return self.jobs.submit(self.deck(deck_id, n), n, question, viewer=viewer)

    def get_job(self, job_id: str) -> Job:
        job = self.jobs.rows.get(job_id)
        if job is None:
            raise FileError(404, f"no job {job_id}")
        return job

    # ledger -------------------------------------------------------------------------------------

    def get_ledger(
        self,
        deck_id: int,
        slide: int | None = None,
        mode: str | None = None,
        acceptance: str | None = None,
    ) -> dict[str, Any]:
        deck = self.deck(deck_id, slide)
        return {
            "meta": deck.meta or {},
            "chain": self.ledger.verify_chain(deck_id),
            "events": [e.model_dump() for e in self.ledger.list_events(deck_id, slide, mode, acceptance)],
        }

    def add_ledger_event(self, deck_id: int, item: LedgerEventIn) -> LedgerEvent:
        return self.ledger.add_event(deck_id, item, origin="lectern")

    def record_ledger_verdict(self, deck_id: int, verdict: VerdictIn) -> LedgerEvent:
        ev = self.ledger.record_verdict(deck_id, verdict)
        self.catalog.sync_deck(deck_id, touch_updated=True)
        return ev

    def export_ledger(self, deck_id: int) -> str:
        self.deck(deck_id)
        return self.ledger.export_jsonl(deck_id)

    def sync_ledger(
        self, deck_id: int, sync_url: str | None = None, token: str | None = None
    ) -> dict[str, Any]:
        return self.ledger.sync_to_nabla(deck_id, self.jobs.http, sync_url=sync_url, token=token)
