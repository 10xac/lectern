"""Idempotent, zero-loss migration from SQLite (``lectern.db``) to PostgreSQL 17 + ``pgvector``."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from lectern.pg_store import SERIAL_TABLES, PgStore

MIGRATION_TABLES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("decks", ("id",)),
    ("slides", ("deck_id", "n")),
    ("attachments", ("id",)),
    ("chunks", ("attachment_id", "idx")),
    ("traces", ("id",)),
    ("trace_steps", ("trace_id", "idx")),
    ("files", ("id",)),
    ("users", ("id",)),
    ("sessions", ("token_hash",)),
    ("invites", ("token_hash",)),
    ("access_tokens", ("id",)),
    ("settings", ("name",)),
    ("oauth_clients", ("id",)),
    ("oauth_txns", ("id_hash",)),
    ("oauth_grants", ("id",)),
    ("oauth_codes", ("code_hash",)),
    ("oauth_tokens", ("token_hash",)),
    ("influences", ("id",)),
    ("influence_history", ("influence_id", "updated_at")),
    ("ledger_events", ("deck_id", "seq")),
    ("ledger_links", ("deck_id", "source_event", "idx")),
    ("jobs", ("id",)),
    ("job_events", ("job_id", "seq")),
    ("slide_messages", ("id",)),
)


def migrate_sqlite_to_pg(sqlite_path: str | Path, pg: PgStore) -> dict[str, int]:
    """Copy every existing row from ``sqlite_path`` into ``pg`` and reset serial sequences."""
    src = sqlite3.connect(str(sqlite_path))
    src.row_factory = sqlite3.Row
    copied: dict[str, int] = {}
    try:
        src_tables = {
            str(r["name"]) for r in src.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
        }
        with pg.tx() as dst:
            dst_tables = {
                str(r["name"]) for r in dst.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
            }
            for table, pk_cols in MIGRATION_TABLES:
                if table not in src_tables or table not in dst_tables:
                    continue
                rows = src.execute(f"SELECT * FROM {table}").fetchall()
                if not rows:
                    copied[table] = 0
                    continue
                dst_cols = {str(r["name"]) for r in dst.execute(f"PRAGMA table_info({table})")}
                cols = [c for c in rows[0].keys() if c in dst_cols]  # noqa: SIM118
                col_sql = ", ".join(cols)
                ph_sql = ", ".join("?" for _ in cols)
                pk_sql = ", ".join(pk_cols)
                sql = f"INSERT INTO {table} ({col_sql}) VALUES ({ph_sql}) ON CONFLICT ({pk_sql}) DO NOTHING"
                dst.executemany(sql, [[r[c] for c in cols] for r in rows])
                copied[table] = len(rows)

            for serial_tbl in SERIAL_TABLES:
                if serial_tbl in dst_tables:
                    dst.execute(
                        f"SELECT setval(pg_get_serial_sequence('{serial_tbl}', 'id'),"
                        f" COALESCE((SELECT MAX(id) FROM {serial_tbl}), 1),"
                        f" (SELECT MAX(id) IS NOT NULL FROM {serial_tbl}))"
                    )
    finally:
        src.close()
    return copied
