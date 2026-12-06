"""Tests for Lectern v0.6: media ingest, clean geodesic specs, catalog, bulk ops, history & PgStore."""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from lectern.api import build_hub, create_app
from lectern.migrate_pg import migrate_sqlite_to_pg
from lectern.pg_store import PgStore
from lectern.providers.fake import FakeProvider
from lectern.store import Store

PNG_1X1 = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\xc9\xfe\x92\xef\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _client() -> TestClient:
    return TestClient(create_app(Store(), FakeProvider(), clock=lambda: 100.0))


def test_markdown_math_media_blocks_and_legacy_geodesic_cleanup() -> None:
    client = _client()
    md = (
        b"# Affine Sheaf Notes\n\n"
        b"> [!IMPORTANT]\n"
        b"> Offset $b_u \\neq 0$ preserves two-sided cuts.\n\n"
        b"$$\nE(x) = \\sum_{e} \\|A_u x_u + b_u\\|_2^2\n$$\n\n"
        b"![Sheaf Diagram](https://example.org/sheaf.png)\n\n"
        b"@[video](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n"
    )
    res = client.post("/decks", files={"file": ("affine.md", md, "text/markdown")})
    assert res.status_code == 201
    deck = res.json()
    blocks = deck["slides"][0]["spec"]["blocks"]
    btypes = [b["type"] for b in blocks]
    assert "quote" in btypes
    assert "math" in btypes
    assert "image" in btypes
    assert "video" in btypes

    # Standalone PNG upload becomes a media unit served from /media/{id}/{hash}.png
    m_res = client.post("/decks", files={"file": ("architecture_diagram.png", PNG_1X1, "image/png")})
    assert m_res.status_code == 201
    m_deck = m_res.json()
    assert m_deck["source"] == "media"
    src = m_deck["slides"][0]["spec"]["src"]
    assert src.startswith(f"/media/{m_deck['id']}/")
    assert client.get(src).status_code == 200

    # Legacy "[RED · Scrutiny 0.86] Title" is automatically stripped into spec.geodesic on index sync
    hub = client.app.state.hub  # type: ignore[attr-defined]
    with hub.store.tx() as db:
        db.execute(
            "UPDATE slides SET title = ? WHERE deck_id = ? AND n = 1",
            ("[RED - Scrutiny 0.86] Section 3: Affine Formulation", deck["id"]),
        )
    hub.catalog.ensure_all_indexed()
    reloaded = client.get(f"/decks/{deck['id']}").json()
    s1 = reloaded["slides"][0]
    assert s1["title"] == "Section 3: Affine Formulation"
    assert s1["spec"]["geodesic"]["readiness"] == "RED"
    assert s1["spec"]["geodesic"]["scrutiny_score"] == 0.86


def test_catalog_facets_hybrid_unit_search_bulk_ops_and_revision_restore() -> None:
    client = _client()
    d1 = client.post(
        "/decks",
        files={
            "file": (
                "proof.md",
                b"# Spectral Sheaf Theorem\n\n$$\\Delta_0 = \\delta^T \\delta$$\n\nCohomology proof.",
                "text/markdown",
            )
        },
    ).json()
    d2 = client.post(
        "/decks",
        files={"file": ("bench.csv", b"model,score\nclaude,0.94\ngemini,0.93\n", "text/csv")},
    ).json()

    cat = client.get("/decks/catalog?page=1&page_size=10").json()
    assert cat["total"] == 2
    fmt_names = dict(cat["facets"]["formats"])
    assert fmt_names.get("math", 0) >= 1
    assert fmt_names.get("table", 0) >= 1

    # Hybrid RRF unit search filtered by format=math
    u_hits = client.get("/decks/units/search?q=cohomology+sheaf&format=math").json()
    assert len(u_hits["hits"]) == 1
    assert u_hits["hits"][0]["deck_id"] == d1["id"]

    # Edit unit -> creates revision -> telemetry -> restore revision
    client.post(f"/decks/{d1['id']}/telemetry", json={"kind": "view", "seconds": 42.5})
    client.patch(f"/decks/{d1['id']}/slides/1", json={"title": "Edited Title"})
    hist = client.get(f"/decks/{d1['id']}/history").json()
    assert hist["stats"]["view_count"] == 1
    assert hist["stats"]["study_seconds"] == 42.5
    assert hist["stats"]["edit_count"] >= 1
    rev_id = hist["revisions"][0]["id"]

    restored = client.post(f"/decks/{d1['id']}/revisions/{rev_id}/restore")
    assert restored.status_code == 200
    assert restored.json()["title"] == "Spectral Sheaf Theorem"

    # Bulk recategorize, add topics, archive, trash & permanent prune
    assert (
        client.post(
            "/decks/bulk",
            json={"deck_ids": [d1["id"], d2["id"]], "action": "set_category", "category": "Frontier Papers"},
        ).json()["affected"]
        == 2
    )
    assert (
        client.post(
            "/decks/bulk",
            json={"deck_ids": [d1["id"]], "action": "add_topics", "topics": ["sheaf", "affine"]},
        ).status_code
        == 200
    )
    re_res = client.post(f"/decks/{d2['id']}/reanalyze")
    assert re_res.status_code == 200

    client.post("/decks/bulk", json={"deck_ids": [d2["id"]], "action": "archive"})
    assert client.get("/decks/catalog?lifecycle=active").json()["total"] == 1
    assert client.get("/decks/catalog?lifecycle=archived").json()["total"] == 1

    client.post("/decks/bulk", json={"deck_ids": [d2["id"]], "action": "trash"})
    assert client.get("/decks/catalog?lifecycle=trashed").json()["total"] == 1
    client.post("/decks/bulk", json={"deck_ids": [d2["id"]], "action": "prune_permanent"})
    assert client.get(f"/decks/{d2['id']}").status_code == 404


def test_sqlite_to_pgstore_migration_and_pgvector_hybrid_search(tmp_path: Path) -> None:
    from lectern.pg_store import translate_query

    pg_sql, _, _ = translate_query("SELECT data FROM influences WHERE deck_id = ? ORDER BY rowid", (4,))
    assert "ORDER BY ctid" in pg_sql

    # Legacy v0.1 string `slides.agent` values must coerce cleanly to None on load
    leg_store = Store()
    with leg_store.tx() as db:
        leg_id = int(
            db.execute("INSERT INTO decks (title, source, outline) VALUES ('Legacy', 'html', '')").lastrowid
            or 0
        )
        db.execute(
            "INSERT INTO slides (deck_id, n, title, body, notes, html, agent)"
            " VALUES (?, 1, 'S1', 'B', '', '', ?)",
            (leg_id, '"Claude (claude-opus-5-5)"'),
        )
    loaded_leg = leg_store.get_deck(leg_id)
    assert loaded_leg is not None and loaded_leg.slides[0].agent is None

    import psycopg

    dsn = "postgresql://postgres:postgres@127.0.0.1:55999/postgres"
    try:
        with psycopg.connect(dsn, connect_timeout=2) as probe:
            probe.execute("SELECT 1")
    except Exception:
        return  # No local Postgres daemon available in isolated CI

    # 1. Populate a real SQLite database file with a deck, user & settings
    sq_file = tmp_path / "source.db"
    sq_store = Store(sq_file)
    sq_hub = build_hub(sq_store, FakeProvider())
    created = sq_hub.create_deck(
        "sheaf.md", b"# Cellular Sheaf Theory\n\n$$H^0 = \\ker(\\delta_0)$$\n\nGlobal sections."
    )
    assert created.id is not None
    from lectern.ledger import VerdictIn

    sq_hub.record_ledger_verdict(
        created.id, VerdictIn(status="mastered", title="Verified H^0", slide=1, target_event_id="e0")
    )
    sq_hub.users.invite("researcher@example.org", "admin")

    # 2. Create an isolated temporary schema on PostgreSQL 17 + pgvector and migrate!
    schema_name = f"lectern_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(dsn, autocommit=True) as admin_conn:
        admin_conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
        admin_conn.execute(f"CREATE SCHEMA {schema_name}")

    pg_dsn = f"{dsn}?options=-csearch_path%3D{schema_name},public"
    pg = PgStore(pg_dsn, min_size=1, max_size=2)
    try:
        assert pg.is_postgres and pg.has_pgvector
        pg_hub = build_hub(pg, FakeProvider())
        copied = migrate_sqlite_to_pg(sq_file, pg)
        assert copied["decks"] == 1
        assert copied["users"] == 1
        pg_hub.catalog.ensure_all_indexed()

        hits = pg_hub.catalog.search_units("cellular sheaf global sections", format_tag="math")
        assert hits["engine"] == "pgvector_hnsw+rrf"
        assert len(hits["hits"]) == 1
        assert hits["hits"][0]["deck_id"] == created.id

        # Verify sequence reset lets us add another deck cleanly without PK collision
        d2 = pg_hub.create_deck("next.md", b"# Second Deck\n\nBody text.")
        assert d2.id is not None and d2.id > created.id
    finally:
        pg.close()
        with psycopg.connect(dsn, autocommit=True) as admin_conn:
            admin_conn.execute(f"DROP SCHEMA IF EXISTS {schema_name} CASCADE")
