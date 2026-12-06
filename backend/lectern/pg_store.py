"""PostgreSQL 17 + ``pgvector`` storage engine (``PgStore``) with full ``Store`` parity.

Lets every existing Lectern subsystem (``Files``, ``DNA``, ``Ledger``, ``Users``, ``Settings``,
``OAuth``, ``Sharing``, ``JobRows``, ``CatalogService``) run unmodified against a pooled PostgreSQL
database via ``LECTERN_DATABASE_URL``, while keeping ``Store(":memory:")`` fast for unit tests.
"""

from __future__ import annotations

import os
import re
from collections.abc import Iterable, Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import psycopg
from psycopg_pool import ConnectionPool

from lectern.store import ADDED_COLUMNS, SCHEMA, Store

SERIAL_TABLES = frozenset({"decks", "attachments", "traces", "users", "slide_messages", "slide_revisions"})
_PRAGMA_RE = re.compile(r"^\s*PRAGMA\s+table_info\(\s*([a-zA-Z0-9_]+)\s*\)\s*;?\s*$", re.IGNORECASE)
_SQLITE_MASTER_RE = re.compile(
    r"^\s*SELECT\s+name\s+FROM\s+sqlite_master\s+WHERE\s+type\s*=\s*'table'\s*;?\s*$",
    re.IGNORECASE,
)
_INSERT_SERIAL_RE = re.compile(
    r"^\s*INSERT\s+INTO\s+([a-zA-Z0-9_]+)\s*\(([^)]+)\)", re.IGNORECASE | re.DOTALL
)
_IS_PARAM_RE = re.compile(r"\bIS\s+\?", re.IGNORECASE)
_ORDER_ROWID_RE = re.compile(r"\bORDER\s+BY\s+rowid\b", re.IGNORECASE)


class PgRow(dict[str, Any]):
    """Row mapping that supports both ``row['col']`` and positional ``row[0]`` lookups."""

    def __init__(self, cols: Sequence[str], vals: Sequence[Any]) -> None:
        super().__init__(zip(cols, vals, strict=False))
        self._vals = tuple(vals)

    def __getitem__(self, key: str | int) -> Any:
        if isinstance(key, int):
            return self._vals[key]
        return super().__getitem__(key)


class PgCursor:
    """Cursor wrapper exposing ``fetchone``, ``fetchall``, iteration, ``lastrowid`` and ``rowcount``."""

    def __init__(self, rows: list[PgRow], *, lastrowid: int | None = None, rowcount: int = 0) -> None:
        self._rows = rows
        self._idx = 0
        self.lastrowid = lastrowid
        self.rowcount = rowcount

    def fetchone(self) -> PgRow | None:
        if self._idx >= len(self._rows):
            return None
        row = self._rows[self._idx]
        self._idx += 1
        return row

    def fetchall(self) -> list[PgRow]:
        rest = self._rows[self._idx :]
        self._idx = len(self._rows)
        return rest

    def __iter__(self) -> Iterator[PgRow]:
        return iter(self.fetchall())


def _replace_qmarks(sql: str) -> str:
    """Replace SQLite ``?`` placeholders with ``%s`` outside single-quoted SQL literals."""
    out: list[str] = []
    in_quote = False
    i = 0
    while i < len(sql):
        ch = sql[i]
        if ch == "'":
            out.append(ch)
            if in_quote and i + 1 < len(sql) and sql[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == "%":
            out.append("%%")
        elif ch == "?" and not in_quote:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def translate_ddl_statement(stmt: str) -> str:
    """Translate one SQLite ``CREATE TABLE`` / ``CREATE INDEX`` statement to PostgreSQL."""
    s = re.sub(r"\bid\s+INTEGER\s+PRIMARY\s+KEY(?:\s+AUTOINCREMENT)?\b", "id BIGSERIAL PRIMARY KEY", stmt)
    s = re.sub(r"\bREAL\b", "DOUBLE PRECISION", s)
    return s


def translate_query(sql: str, params: Sequence[Any]) -> tuple[str, tuple[Any, ...], bool]:
    """Translate a parameterized query and report whether ``RETURNING id`` was appended."""
    if m := _PRAGMA_RE.match(sql):
        return (
            "SELECT column_name AS name FROM information_schema.columns"
            " WHERE table_schema = current_schema() AND table_name = %s",
            (m.group(1).lower(),),
            False,
        )
    if _SQLITE_MASTER_RE.match(sql):
        return (
            "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()",
            (),
            False,
        )
    pg_sql = _IS_PARAM_RE.sub("IS NOT DISTINCT FROM ?", sql)
    pg_sql = _ORDER_ROWID_RE.sub("ORDER BY ctid", pg_sql)
    pg_sql = _replace_qmarks(pg_sql)
    wants_id = False
    if (im := _INSERT_SERIAL_RE.match(pg_sql)) and "RETURNING" not in pg_sql.upper():
        table = im.group(1).lower()
        cols = {c.strip().lower() for c in im.group(2).split(",")}
        if table in SERIAL_TABLES and "id" not in cols:
            pg_sql = pg_sql.rstrip().rstrip(";") + " RETURNING id"
            wants_id = True
    return pg_sql, tuple(params), wants_id


class PgTx:
    """SQLite-compatible transaction facade backed by a pooled ``psycopg.Connection``."""

    def __init__(self, conn: psycopg.Connection[Any]) -> None:
        self._conn = conn

    def execute(self, sql: str, params: Sequence[Any] = ()) -> PgCursor:
        pg_sql, pg_params, wants_id = translate_query(sql, params)
        with self._conn.cursor() as cur:
            if pg_params:
                cur.execute(pg_sql, pg_params)
            else:
                cur.execute(pg_sql)
            rc = cur.rowcount if cur.rowcount >= 0 else 0
            if cur.description is None:
                return PgCursor([], rowcount=rc)
            cols = [d.name for d in cur.description]
            raw_rows = cur.fetchall()
            rows = [PgRow(cols, r) for r in raw_rows]
            last_id = int(rows[0]["id"]) if wants_id and rows else None
            return PgCursor([] if wants_id else rows, lastrowid=last_id, rowcount=rc)

    def executemany(self, sql: str, seq_of_params: Iterable[Sequence[Any]]) -> None:
        items = [tuple(p) for p in seq_of_params]
        if not items:
            return
        pg_sql, _, _ = translate_query(sql, items[0])
        with self._conn.cursor() as cur:
            cur.executemany(pg_sql, items)

    def executescript(self, script: str) -> None:
        for raw in script.split(";"):
            stmt = raw.strip()
            if not stmt:
                continue
            cleaned = "\n".join(ln for ln in stmt.splitlines() if not ln.strip().startswith("--")).strip()
            if cleaned:
                with self._conn.cursor() as cur:
                    cur.execute(translate_ddl_statement(cleaned))


class PgStore(Store):
    """Pooled PostgreSQL + ``pgvector`` implementation of ``lectern.store.Store``."""

    is_postgres = True

    def __init__(self, dsn: str, *, min_size: int = 1, max_size: int | None = None) -> None:
        env_max = max(4, int(os.environ.get("LECTERN_PG_POOL_MAX", "24")))
        pool_max = max_size if max_size is not None else env_max
        self._dsn = dsn
        self._pool = ConnectionPool(conninfo=dsn, min_size=min_size, max_size=pool_max, open=True)
        self.has_pgvector = False
        with self.tx() as db:
            try:
                db.execute("CREATE EXTENSION IF NOT EXISTS vector")
                self.has_pgvector = True
            except Exception:
                self.has_pgvector = False
        with self.tx() as db:
            db.executescript(SCHEMA)
            for table, column, kind in ADDED_COLUMNS:
                pg_kind = "DOUBLE PRECISION" if kind == "REAL" else kind
                have = {r["name"] for r in db.execute(f"PRAGMA table_info({table})")}
                if column not in have:
                    db.execute(f"ALTER TABLE {table} ADD COLUMN {column} {pg_kind}")

    def __repr__(self) -> str:
        return "PgStore(...)"

    def close(self) -> None:
        self._pool.close()

    @contextmanager
    def tx(self) -> Iterator[Any]:
        with self._pool.connection() as conn, conn.transaction():
            yield PgTx(conn)


def is_postgres_target(value: str) -> bool:
    return value.strip().startswith(("postgresql://", "postgres://"))


def store_from_env(default_path: str | Path = "lectern.db") -> Store:
    """Resolve ``PgStore`` when ``LECTERN_DATABASE_URL`` (or ``LECTERN_DB``) names Postgres."""
    dsn = os.environ.get("LECTERN_DATABASE_URL", "").strip()
    if dsn and is_postgres_target(dsn):
        return PgStore(dsn)
    db_val = os.environ.get("LECTERN_DB", str(default_path)).strip()
    if is_postgres_target(db_val):
        return PgStore(db_val)
    return Store(db_val)
