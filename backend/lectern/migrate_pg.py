"""Idempotent, zero-loss migration from SQLite (``lectern.db``) to PostgreSQL 17 + ``pgvector``."""

from __future__ import annotations

import sqlite3
from pathlib import Path

from lectern.pg_store import SERIAL_TABLES, PgStore

MIGRATION_TABLES: tuple[str, ...] = (
    "decks",
    "slides",
    "attachments",
    "chunks",
    "traces",
    "trace_steps",
    "files",
    "users",
    "sessions",
    "invites",
    "access_tokens",
    "settings",
    "oauth_clients",
    "oauth_txns",
    "oauth_grants",
    "oauth_codes",
    "oauth_tokens",
    "influences",
    "influence_history",
    "ledger_events",
    "ledger_links",
    "jobs",
    "job_events",
    "slide_messages",
)
KEYLESS_TABLES = frozenset({"influence_history", "ledger_links"})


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
            for table in MIGRATION_TABLES:
                if table not in src_tables or table not in dst_tables:
                    continue
                rows = src.execute(f"SELECT * FROM {table}").fetchall()
                if not rows:
                    copied[table] = 0
                    continue
                if table in KEYLESS_TABLES:
                    existing_cnt = int(dst.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0])
                    if existing_cnt > 0:
                        copied[table] = 0
                        continue
                dst_cols = {str(r["name"]) for r in dst.execute(f"PRAGMA table_info({table})")}
                cols = [c for c in rows[0].keys() if c in dst_cols]  # noqa: SIM118
                col_sql = ", ".join(cols)
                ph_sql = ", ".join("?" for _ in cols)
                conflict = "" if table in KEYLESS_TABLES else " ON CONFLICT DO NOTHING"
                sql = f"INSERT INTO {table} ({col_sql}) VALUES ({ph_sql}){conflict}"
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
