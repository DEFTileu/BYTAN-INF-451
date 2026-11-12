# Production: switching to server/ (v2)

The new `main` runs `server/` (FastAPI) and the redesigned frontend. Merging the change that carries
this file turns automatic deploys back on, so do steps 1–2 **before** that merge.

## What changes in production

| | Before (`main_old`) | After |
|---|---|---|
| API image | `backend/` | `server/` (`Dockerfile.api`) |
| Database | `bytan` in `bytan_db` | `bytan_v2` in the same container; `bytan` is not touched |
| API address | `api-bytan.javazhan.tech` | `bytan.javazhan.tech/api/…` (same origin as the site) |
| Chat transport | SSE | WebSocket `/api/chats/{id}/ws` |
| SDU redirect | `api-bytan…/api/v1/auth/sdu-platform/callback` | `https://bytan.javazhan.tech/api/auth/sdu/callback` |

Students sign in again after the switch; old chats stay in `bytan` and are not migrated.

## 1. Server: add two values to `.env.production`

On the server, in `/home/ubuntu/projects/bytan/.env.production`, add (keep everything that is there):

```
BYTAN_DB_URL=postgresql+psycopg://<POSTGRES_USER>:<POSTGRES_PASSWORD>@bytan-db:5432/bytan_v2
BYTAN_JWT_SECRET=<python -c "import secrets; print(secrets.token_urlsafe(48))">
```

Use the same user and password as `POSTGRES_USER` / `POSTGRES_PASSWORD` in that file. Reused as they
are: `SDU_PLATFORM_CLIENT_ID`, `SDU_SESSION_KEY`, `BYTAN_LLM_API_KEY`, `BYTAN_LLM_MODEL`.
`docker-compose.production.yml` sets `BYTAN_ENV=production`, `COOKIE_SECURE=true` and the SDU redirect.
Without `BYTAN_JWT_SECRET` the API refuses to start, the health check fails and the deploy rolls back.

## 2. SDU Platform: allow the new redirect

In the SDU Platform client used by BYTAN, add the redirect URI
`https://bytan.javazhan.tech/api/auth/sdu/callback`. Until then email sign-in works and SDU sign-in
returns to `/login` with "SDU sign-in failed".

## 3. Merge

The merge builds both images; `deploy.yml` then:
1. creates the `bytan_v2` database if it is missing,
2. runs `alembic upgrade head` from the new image,
3. replaces `bytan_api` / `bytan_web`, waits for `/health`,
4. writes `deploy/nginx/bytan.conf` into `sdu_platform_nginx` and reloads it (this adds `/api/` and the
   WebSocket location to `bytan.javazhan.tech`).

Any failure restores the previous images.

## 4. Check

- `https://bytan.javazhan.tech` opens, email and SDU sign-in work, a chat answer streams.
- `docker logs bytan_api | grep llm_call`: `reasoning_tokens=0`, `cached_tokens` above 0 from the
  second message of a chat. `model unavailable, keyword router answers this turn` means no OpenRouter
  provider met the privacy settings in `server/bytan/assistant/llm.py`.

## Rollback

Run the old images by tag: `IMAGE_TAG=<old sha tag> docker compose -f docker-compose.production.yml up -d --no-deps api web`
with `main_old` checked out on the server. The old database `bytan` was never changed. The nginx
config from this change only adds locations to `bytan.javazhan.tech`; `api-bytan.javazhan.tech` still
proxies to whatever `bytan_api` runs.
