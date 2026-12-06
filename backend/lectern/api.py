"""The HTTP API (FastAPI).

    POST /decks                          upload a deck (multipart ``file``) → the deck
    GET  /decks                          the deck list
    GET  /decks/{id}                     one deck with its slides and attachments
    POST /decks/{id}/attachments         upload author data (multipart ``file``)
    POST /decks/{id}/slides/{n}/ask      {question, agent?} → 202 job (see ``jobs/routes.py``)
    GET  /traces/{id}                    one graph run, step by step
    GET  /agents/resolve?deck=&slide=    the effective AgentSpec, each field's layer, key set/unset
    PUT  /decks/{id}/agent               the deck's AgentSpec layer (JSON object, or null)
    PUT  /decks/{id}/slides/{n}/agent    one slide's AgentSpec layer

An ask also takes ``agent``, the request's override (persona, an allow-listed model, fewer tools,
a lower budget). A refused override or layer is a 422.

Uploads are capped at 20 MB per file; decks at 200 slides (the ``normalise`` node).
"""

from __future__ import annotations

import logging
import os
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any

from fastapi import Body, FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from lectern import guard, mcp_server, service
from lectern.agents import resolve
from lectern.auth_routes import add_auth_routes
from lectern.blobs import BlobStore, MemoryBlobs, blobs_from_env, problem
from lectern.catalog import CatalogService
from lectern.catalog.routes import add_catalog_routes
from lectern.deck_routes import add_deck_routes
from lectern.dna import DNA
from lectern.dna.routes import add_dna_routes
from lectern.docs_routes import add_docs_routes
from lectern.files import Files
from lectern.http import Http
from lectern.hub import Hub
from lectern.jobs.manager import JobManager
from lectern.jobs.routes import add_job_routes
from lectern.jobs.system1 import resolve_system1
from lectern.ledger import Ledger
from lectern.ledger.routes import add_ledger_routes
from lectern.models import Attachment, Deck, Trace
from lectern.oauth import OAuth
from lectern.oauth_routes import add_oauth_routes
from lectern.pg_store import PgStore, store_from_env
from lectern.providers.base import Provider, get_provider, provider_for
from lectern.settings import Settings
from lectern.sharing import Sharing, add_sharing_routes
from lectern.store import Store
from lectern.users import Users

MAX_UPLOAD_BYTES = 20 * 1024 * 1024


class DeckOut(Deck):
    """A deck as the API returns it: with its attachments."""

    attachments: list[Attachment] = Field(default_factory=list)


class DeckSummary(BaseModel):
    id: int
    title: str
    source: str
    visibility: str = "private"


AgentLayer = Annotated[dict[str, Any] | None, Body()]


def read_upload(file: UploadFile) -> bytes:
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"files are limited to {MAX_UPLOAD_BYTES // (1024 * 1024)} MB")
    return data


class WebApp(StaticFiles):
    """The built web app. A page path the app routes itself (``/connect/authorize``, ``/admin/users``)
    gets ``index.html``; a missing file with an extension stays a 404."""

    async def get_response(self, path: str, scope: Any) -> Response:
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:  # StaticFiles raises its 404 rather than returning it
            if exc.status_code != 404 or "." in path.rsplit("/", 1)[-1]:
                raise
            return await super().get_response("index.html", scope)


def build_hub(
    store: Store | None = None,
    provider: Provider | None = None,
    clock: Callable[[], float] | None = None,
    providers: service.ProviderFactory | None = None,
    blobs: BlobStore | None = None,
    http: Http | None = None,
) -> Hub:
    """Wire the store, registry, DNA and job manager. The API, ``lectern mcp`` and the CLI share it.

    ``providers`` builds one provider per agent instance; by default each instance's model binding
    is honoured, unless the caller passed a single ``provider`` (tests), which then answers for all.
    Blobs default to ``LECTERN_BLOBS``, or to memory when the caller passed its own store (tests).
    """
    db = store or store_from_env("lectern.db")
    settings = Settings(db)  # applies what admins stored before any provider is built
    model = provider or get_provider()
    per_instance = providers or (None if provider else provider_for)
    files = Files(db, blobs or (MemoryBlobs() if store else blobs_from_env()))
    dna = DNA(db, files)
    ledger = Ledger(db)
    catalog = CatalogService(db)
    jobs = JobManager(
        db, model, per_instance, clock=clock or time.perf_counter, http=http, dna=dna, ledger=ledger
    )
    users = Users(db)
    issuer = (os.environ.get("LECTERN_PUBLIC_URL") or "http://127.0.0.1:8000").rstrip("/")
    return Hub(
        db,
        files,
        dna,
        jobs,
        users,
        settings,
        OAuth(db, users, issuer, f"{issuer}/mcp"),
        ledger,
        catalog,
    )


def create_app(*args: Any, **kwargs: Any) -> FastAPI:
    """Build the app; the arguments are ``build_hub``'s. Tests pass an in-memory store, the fake
    provider and a fake clock."""
    hub = build_hub(*args, **kwargs)
    db, jobs = hub.store, hub.jobs
    mcp = mcp_server.build(hub)
    mcp_app = mcp.streamable_http_app(streamable_http_path="/", transport_security=guard.mcp_hosts())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        jobs.recover()  # jobs a previous process was running are failed: interrupted
        if isinstance(db, PgStore):
            sq_path = Path(os.environ.get("LECTERN_DB", ""))
            if sq_path.is_file() and not db.list_decks():
                from lectern.migrate_pg import migrate_sqlite_to_pg

                migrate_sqlite_to_pg(sq_path, db)
        hub.catalog.ensure_all_indexed()
        check_storage(app, hub)
        async with mcp.session_manager.run():
            yield

    app = FastAPI(title="lectern", version="0.6.0", lifespan=lifespan)
    app.state.hub = hub
    guard.install(app, hub.users)
    add_auth_routes(app, hub.users, hub.settings, guard.auth_on(os.environ))
    app.state.oauth = hub.oauth
    app.state.sharing = Sharing(db)
    add_sharing_routes(app, app.state.sharing)
    add_oauth_routes(app, hub.oauth)
    add_health(app)

    app.mount("/mcp", mcp_app)
    add_catalog_routes(app, hub)
    add_docs_routes(app)

    @app.post("/decks", status_code=201)
    def upload_deck(file: UploadFile) -> DeckOut:
        deck = hub.create_deck(file.filename or "deck", read_upload(file))
        return DeckOut(**deck.model_dump())

    @app.get("/decks")
    def list_decks(request: Request) -> list[DeckSummary]:
        decks = db.list_decks()
        if getattr(request.state, "user", None) is None and app.state.auth_on:  # a visitor: shared decks only
            decks = [d for d in decks if d.visibility != "private"]
        return [
            DeckSummary(id=d.id or 0, title=d.title, source=d.source, visibility=d.visibility) for d in decks
        ]

    @app.get("/decks/{deck_id}")
    def get_deck(deck_id: int) -> DeckOut:
        return DeckOut(**hub.deck(deck_id).model_dump(), attachments=db.attachments(deck_id))

    @app.post("/decks/{deck_id}/attachments", status_code=201)
    def add_attachment(deck_id: int, file: UploadFile) -> Attachment:
        hub.deck(deck_id)
        return service.attach(db, deck_id, file.filename or "data.txt", read_upload(file))

    @app.get("/traces/{trace_id}")
    def get_trace(trace_id: int) -> Trace:
        trace = db.get_trace(trace_id)
        if trace is None:
            raise HTTPException(404, f"no trace {trace_id}")
        return trace

    add_deck_routes(app, hub)
    add_agent_routes(app, hub)
    add_job_routes(app, jobs, hub.deck)
    add_dna_routes(app, hub, read_upload)
    add_ledger_routes(app, hub)
    static = os.environ.get("LECTERN_STATIC")  # the built web app, served by the same process
    if static and Path(static).is_dir():
        app.mount("/", WebApp(directory=static, html=True), name="web")
    return app


def check_storage(app: FastAPI, hub: Hub) -> None:
    """Say loudly, at startup and on /health, when files cannot be stored (a volume the server's
    user cannot write). /health stays 200 so a deploy keeps serving what it can."""
    app.state.storage = problem(hub.files.blobs)
    if app.state.storage:
        logging.getLogger("lectern").error(
            "FILE STORAGE IS NOT WRITABLE: uploads and new slides will fail (%s). "
            "See deploy/README.md, 'File storage permissions'.",
            app.state.storage,
        )


def add_health(app: FastAPI) -> None:
    @app.get("/health")
    def health() -> dict[str, str]:
        hub: Hub = app.state.hub
        engine = (
            "postgres+pgvector"
            if (hub.store.is_postgres and hub.store.has_pgvector)
            else ("postgres" if hub.store.is_postgres else "sqlite")
        )
        storage = getattr(app.state, "storage", None)
        if storage:
            return {"status": "degraded", "storage": storage, "db": engine, "version": app.version}
        return {"status": "ok", "db": engine, "version": app.version}


def add_agent_routes(app: FastAPI, hub: Hub) -> None:
    """``/agents/resolve`` and the deck and slide agent layers."""

    @app.get("/agents/resolve")
    def resolve_agent(deck: int, slide: int | None = None) -> dict[str, Any]:
        loaded = hub.deck(deck, slide)
        return resolve(loaded, slide).public() | {"system1": resolve_system1(os.environ).public(os.environ)}

    @app.put("/decks/{deck_id}/agent")
    def put_deck_agent(deck_id: int, agent: AgentLayer = None) -> dict[str, Any]:
        deck = hub.deck(deck_id)
        return resolve(service.set_agent(hub.store, deck, None, agent), None).public()

    @app.put("/decks/{deck_id}/slides/{n}/agent")
    def put_slide_agent(deck_id: int, n: int, agent: AgentLayer = None) -> dict[str, Any]:
        deck = hub.deck(deck_id, n)
        return resolve(service.set_agent(hub.store, deck, n, agent), n).public()
