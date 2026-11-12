# Production: Railway (API) + Vercel (site)

- **Site:** Vercel serves `frontend/` at `bytan.javazhan.tech` and proxies every `/api/*` request to
  the Railway API, so cookies and sign-in stay on the site's own host.
- **API:** Railway project `bytan`, environment `production`, service `api`
  (`api-bytan.javazhan.tech`), built from `Dockerfile.api` (`server/`). Both deploy on every push to
  `main`.
- **Database:** the `bytan` database on the shared RDS instance, role `bytan_app`. Other projects'
  databases live on the same instance; never touch them.
- **Chat WebSocket:** Vercel's proxy does not carry WebSockets, so the browser asks
  `POST /api/chats/{id}/socket` (through the proxy, with cookies) for a one-minute ticket and connects
  to `wss://api-bytan.javazhan.tech/api/chats/{id}/ws?ticket=…`. The server accepts the Origins in
  `BYTAN_ALLOWED_ORIGINS` (or the old `CORS_ORIGINS` JSON list).

`railway.toml` runs `alembic upgrade head` before each deployment and checks `/health`. A failed
migration fails the deployment before the new API is promoted; after a schema change also check
the affected authenticated endpoint, not only `/health`.

## Railway variables (service `api`)

| Variable | Notes |
|---|---|
| `BYTAN_DB_URL` | the database URL; `postgres://`/`postgresql://` get the psycopg driver added |
| `BYTAN_ENV` | `production` |
| `BYTAN_JWT_SECRET` | 32+ random characters |
| `COOKIE_SECURE` | `true` |
| `SDU_PLATFORM_CLIENT_ID`, `SDU_SESSION_KEY`, `SDU_PLATFORM_BASE_URL` | old names, still read |
| `SDU_PLATFORM_REDIRECT_URI` | the URI registered with SDU Platform; `/api/v1/auth/sdu-platform/callback` is served as an alias of `/api/auth/sdu/callback` |
| `CORS_ORIGINS` or `BYTAN_ALLOWED_ORIGINS` | sites allowed to open the chat WebSocket |
| `BYTAN_LLM_API_KEY`, `BYTAN_LLM_MODEL` | OpenRouter; empty key = keyword router |

Never print the database URL or any secret in commands or logs.

## History

On 2026-11-12 `server/` replaced the old `backend/`. The old tables were dropped from `bytan`
(a `pg_dump` was taken first and kept off the repository) and `server/`'s migrations created the new
schema. The old code is on the `main_old` branch.
