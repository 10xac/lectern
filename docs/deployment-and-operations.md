# Lectern Deployment & Operations Guide (PostgreSQL 17 + `pgvector`, CI/CD & `release-please`)

This guide documents the production and development deployment architecture for **Lectern** (`lectern.10academy.org` and `dev-lectern.10academy.org`), including **PostgreSQL 17 + `pgvector` (`PgStore`)**, automatic SQLite-to-PostgreSQL migration, **GitHub Actions secrets & variables**, **`release-please` automated releases**, forced-command SSH deploy keys, backups, and operational lessons learned.

---

## 1. Deployment Topology

Lectern runs co-located with Nabla behind host `nginx` (wildcard TLS `*.10academy.org`) with isolated Docker Compose stacks and dedicated PostgreSQL 17 + `pgvector` (`0.8.7-pg17`) instances:

| Environment | Public URL | Host | Local Loopback Port | Host Directory | Compose Project |
|---|---|---|---|---|---|
| **Production** | `https://lectern.10academy.org` | `h4aiqem2` (`217.65.145.176`) | `127.0.0.1:8790` | `/opt/lectern` | `lectern-prod` |
| **Development** | `https://dev-lectern.10academy.org` | Dev VPS (`145.223.121.147`) | `127.0.0.1:8790` | `/opt/lectern-dev` | `lectern-dev` |

```
browser / AI tool ──https──▶ nginx (:443) ──▶ 127.0.0.1:8790 ──▶ lectern (:8000 uvicorn)
                                                                     │   └── volume: lectern-blobs (/data/blobs)
                                                                     ▼
                                                          postgres (pgvector/pgvector:0.8.7-pg17)
                                                          volume: lectern-pgdata
```

---

## 2. Database Architecture: PostgreSQL 17 + `pgvector` (`PgStore`)

In `v0.6+`, Lectern moved from single-file `sqlite3` to **PostgreSQL 17 + `pgvector`** (`backend/lectern/pg_store.py`, `backend/lectern/migrate_pg.py`) as its production/dev persistence and hybrid search engine:

- **Connection Pooling & Concurrency:** Uses `psycopg_pool.ConnectionPool` (`min_size=2, max_size=24`) with $O(1)$ atomic telemetry upserts so public shared decks handle thousands of concurrent views alongside active authors and background Ask jobs without lock contention.
- **Hybrid `tsvector` + `pgvector` RRF Search:** `unit_index` combines a PostgreSQL `tsvector` GIN lexical index with a `vector(1024)` HNSW cosine index (`USING hnsw (embedding vector_cosine_ops)`) fused via Reciprocal Rank Fusion (`k=60`), filterable by format (`slide`, `markdown`, `doc`, `table`, `graph`, `math`, `code`, `image`, `video`), category, and scrutiny band (`RED`, `AMBER`, `BLUE`, `GREEN`).
- **Offline Unit-Test Parity:** When `LECTERN_DATABASE_URL` is unset (`make check` or `make dev` without Postgres), `open_store()` transparently opens SQLite (`Store`) so all 214+ backend unit tests run offline in seconds.
- **Automatic First-Boot Migration:** When `LECTERN_DATABASE_URL=postgresql://...` is set and PostgreSQL has 0 users/decks while `/data/lectern.db` exists, Lectern automatically snapshots `/data/lectern.db` and runs `migrate_sqlite_to_pg()` across all tables (`users`, `decks`, `slides`, `attachments`, `chunks`, `files`, `influences`, `ledger_events`, `jobs`, `slide_messages`, `deck_catalog`, `unit_index`, etc.), resetting PostgreSQL `SERIAL`/`BIGSERIAL` sequences cleanly.
  - Manual CLI migration command:
    ```bash
    uv run lectern migrate-sqlite-to-pg --sqlite /data/lectern.db --pg "$LECTERN_DATABASE_URL"
    ```

---

## 3. GitHub Repository Settings, Secrets & Variables (`10xac/lectern`)

Lectern runs three coordinated GitHub Actions workflows in `.github/workflows/`:
1. **`ci.yml`** — Runs `ruff`, `mypy --strict`, `pytest`, `pnpm lint typecheck test`, `loc_budget.py`, `check_forbidden_paths.py`, and Docker build check on every push and PR.
2. **`deploy-dev.yml`** — Automatically builds and ships `main` to `dev-lectern.10academy.org` whenever `ci.yml` succeeds on `main`.
3. **`release-please.yml` $\to$ `deploy-prod.yml`** — Maintains a SemVer Release PR from Conventional Commits (`feat:`, `fix:`, `docs:`). Merging the Release PR tags `v0.x.y`, creates a GitHub Release, and invokes `deploy-prod.yml` to deploy `h4aiqem2` (`lectern.10academy.org`).

### 3.1 Required GitHub Actions Permission
In GitHub $\to$ **Settings $\to$ Actions $\to$ General $\to$ Workflow permissions**, enable:
- `[x] Allow GitHub Actions to create and approve pull requests` *(Required for `release-please`)*

### 3.2 Required GitHub Actions Secrets (`Settings -> Secrets and variables -> Actions -> Secrets`)

| Secret Name | Workflow | Description |
|---|---|---|
| `DEPLOY_PROD_SSH_KEY` | `deploy-prod.yml` | Private Ed25519 SSH key for `lectern-deploy@217.65.145.176` (`h4aiqem2`), restricted via `authorized_keys` `command="/opt/lectern/bin/deploy-prod",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty`. |
| `DEPLOY_PROD_KNOWN_HOSTS` | `deploy-prod.yml` | Pinned host public key from `ssh-keyscan -t ed25519 217.65.145.176`. |
| `DEPLOY_DEV_SSH_KEY` | `deploy-dev.yml` | Private Ed25519 SSH key for `lectern-deploy@145.223.121.147`, restricted to `/opt/lectern-dev/bin/deploy-dev`. |
| `DEPLOY_DEV_KNOWN_HOSTS` | `deploy-dev.yml` | Pinned host public key from `ssh-keyscan -t ed25519 145.223.121.147`. |

### 3.3 Optional GitHub Actions Variables (`Variables`)

| Variable Name | Default Value | Purpose |
|---|---|---|
| `DEPLOY_PROD_HOST` | `217.65.145.176` | Production host (`h4aiqem2`) |
| `DEPLOY_PROD_USER` | `lectern-deploy` | Dedicated deploy user on prod |
| `DEPLOY_PROD_CMD` | `/opt/lectern/bin/deploy-prod deploy` | Forced-command deploy script on prod |
| `PROD_PUBLIC_URL` | `https://lectern.10academy.org` | Public URL verified after prod deploy |
| `DEPLOY_DEV_HOST` | `145.223.121.147` | Development host |
| `DEPLOY_DEV_USER` | `lectern-deploy` | Dedicated deploy user on dev |
| `DEPLOY_DEV_CMD` | `/opt/lectern-dev/bin/deploy-dev deploy` | Forced-command deploy script on dev |
| `DEV_PUBLIC_URL` | `https://dev-lectern.10academy.org` | Public URL verified after dev deploy |

---

## 4. Host `.env` Variables & Secret Backup

`/opt/lectern/.env` (mode `600`) controls runtime configuration:

| Variable | Required | Purpose |
|---|---|---|
| `LECTERN_HOSTS` | **Yes** | Comma-separated public hostnames (`lectern.10academy.org`). MCP rejects unknown `Host` headers. |
| `LECTERN_PUBLIC_URL` | **Yes** | Canonical HTTPS URL (`https://lectern.10academy.org`) used for invite and OAuth links. |
| `LECTERN_SECRET_KEY` | **Yes** | **Master Fernet key** encrypting admin-stored LLM/Exa/OpenRouter keys in `settings`. Auto-minted by `deploy-host` if absent — **back up immediately in your password vault!** |
| `LECTERN_PG_PASSWORD` | Auto | Host-local PostgreSQL password auto-minted by `deploy-host` on first boot. |
| `LECTERN_DATABASE_URL` | Auto | `postgresql://lectern:${LECTERN_PG_PASSWORD}@postgres:5432/lectern`. |
| `LECTERN_PORT` | Optional | Loopback port forwarded by host nginx (default `8790`). |
| `LECTERN_MAX_ASKS_PER_DAY` | Optional | Global daily question budget across users and public share viewers (default `200`). |
| `LECTERN_ASKS_PER_MINUTE` | Optional | Per-IP rate limit for `/ask` and public telemetry (default `10` / `60` telemetry). |

---

## 5. Backups, Rollbacks & Operational Wisdom

### 5.1 Online PostgreSQL + Blobs Backup
```bash
set -euo pipefail
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
docker exec lectern-prod-postgres-1 pg_dump -U lectern -Fc lectern > "/opt/lectern/backups/lectern-pg-${STAMP}.dump"
docker exec lectern-prod-lectern-1 tar -C /data -czf - blobs > "/opt/lectern/backups/lectern-blobs-${STAMP}.tgz"
chmod 600 "/opt/lectern/backups/lectern-pg-${STAMP}.dump" "/opt/lectern/backups/lectern-blobs-${STAMP}.tgz"
```

### 5.2 Manual Ship & Instant Rollback
- Ship directly from workstation: `./scripts/ship.sh h4aiqem2 prod`
- Check status on host: `/opt/lectern/bin/deploy-prod status`
- Automatic rollback: if `/health` does not report `"status":"ok"` within 120 seconds, `deploy-host` automatically restores `/opt/lectern/state/previous`.

### 5.3 PostgreSQL Migration Footguns Solved
1. **`ORDER BY rowid` $\to$ `ORDER BY ctid`:** Legacy SQLite queries using `ORDER BY rowid` (such as `influences.py`) fail on PostgreSQL with `UndefinedColumn: column "rowid" does not exist`; `pg_store.py` translates `ORDER BY rowid` to `ORDER BY ctid` (and new queries sort by explicit `id`).
2. **Legacy String `slides.agent` Coercion:** Pre-v0.2 migrated decks could store `slides.agent` as a JSON string (`"Claude (...)"`) instead of an `AgentSpec` object; `loads_dict()` in `store.py` safely coerces non-dict JSON values to `{}` so legacy decks open and answer questions cleanly.
3. **SSE Job Error Surfacing:** Background Ask jobs emit structured `job.failed` SSE messages surfaced directly in `useSlideChat.ts` so configuration or provider errors never leave a perpetual spinner.
