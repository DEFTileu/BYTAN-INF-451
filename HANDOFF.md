# BYTAN — handoff (2026-11-13)

Read this first, then `CLAUDE.md` / `AGENTS.md`. It records what is live, how it is wired, what is
unfinished, and the traps that cost time. Everything below was true on `main` at the time of writing.

## 1. What BYTAN is now

The **new `main`** is a full rewrite (redesign + new server). The old code is on branch **`main_old`**
(its `backend/` folder is still in the tree on `main` as reference only — nothing runs it).

| Part | Where | Notes |
|---|---|---|
| Frontend | `frontend/` | React 19 + TS + Vite + TanStack Query + Tailwind v4. Contract hand-mirrored in `frontend/src/api/types.ts`. |
| Server | `server/` | FastAPI, SQLAlchemy 2, Alembic (`server/migrations`), PyJWT, psycopg 3. Contract: `server/bytan/schemas.py`. |
| Domain rules | `server/bytan/domain/` | eligibility, conflicts, timetable, recommend, periods, grades. Pure functions; the LLM only explains. |
| Assistant | `server/bytan/assistant/` | `llm.py` (OpenRouter), `agent.py` (turn loop), `tools.py` (13 tools), `fallback.py` (keyword router when the model is unavailable). |
| SDU data | `server/bytan/sdu_live.py`, `sdu_platform.py`, `routes/sdu.py` | Live data through the student's SDU Platform token. |

## 2. Production

- **Site:** Vercel project `bytan-inf-451` → `https://bytan.javazhan.tech`. Vercel proxies every
  `/api/*` to Railway (rule lives in Vercel, not in the repo).
- **API:** Railway project `bytan`, env `production`, service `api` → `https://api-bytan.javazhan.tech`,
  region **EU West (Amsterdam)**. Built from `Dockerfile.api`; `railway.toml` runs `alembic upgrade head`
  before each deploy and checks `/health`.
- **Both auto-deploy on every push to `main`.** A merge to `main` is a production deploy.
- **Database:** database `bytan` (role `bytan_app`) on a **shared AWS RDS** instance in `eu-north-1`. The
  same instance holds other projects' databases (aelys, market, wb_bot, sdu_game, …): touch only `bytan`.
  On 2026-11-12 the old tables were dropped (owner's request) and `server/` migrations created the new
  schema (revision `0001`). Backup of the old data: `~/BYTAN-backups/bytan-prod-20261112-2150.dump`
  (owner's Mac, not in git).
- **Model:** OpenRouter, `deepseek/deepseek-v4.1-flash`, key in Railway `BYTAN_LLM_API_KEY` (sealed: the
  CLI cannot read it; the app can). Request sends `reasoning: {effort: "none"}`, provider
  `{require_parameters, zdr, data_collection: "deny", ignore: ["deepseek"]}` and `session_id` = chat id.
  Logs: one `llm_call` line per model call (tokens, cached tokens, cost, provider, TTFT) and one `llm_turn`
  line per turn — `railway logs --service api | grep llm_`.
- **Sign-in:** SDU Platform OAuth + PKCE only (email sign-up/login is off in production via
  `BYTAN_EMAIL_SIGN_IN`, default off when `BYTAN_ENV=production`; on locally and in tests). The redirect
  registered at SDU is the old path `https://bytan.javazhan.tech/api/v1/auth/sdu-platform/callback`, served
  as an alias of `/api/auth/sdu/callback`.
- **Auth:** JWT access cookie (15 min) + rotating opaque refresh cookie (`/api/auth`), sessions in
  `auth_sessions`.
- **Chat transport:** one WebSocket per open chat. Vercel cannot proxy WebSockets, so the browser gets a
  one-minute ticket from `POST /api/chats/{id}/socket` (through the proxy, with cookies), connects to
  `wss://api-bytan.javazhan.tech/api/chats/{id}/ws`, sends `{"ticket"}` as the first frame, waits for
  `ready`, then sends one `SendMessage` per turn; frames are `{event, data}` (`tool`, `delta`, `card`,
  `question`, `variants`, `done`, `error`). The server re-checks the session before each turn. Stop closes
  the socket (cancels the model call). Origins allowed: `BYTAN_ALLOWED_ORIGINS` or the old `CORS_ORIGINS`.

Railway variables in use (names only): `BYTAN_DB_URL`, `BYTAN_ENV=production`, `BYTAN_JWT_SECRET`,
`COOKIE_SECURE=true`, `SDU_PLATFORM_CLIENT_ID`, `SDU_SESSION_KEY`, `SDU_PLATFORM_BASE_URL`,
`SDU_PLATFORM_REDIRECT_URI`, `CORS_ORIGINS`, `BYTAN_LLM_API_KEY`, `BYTAN_LLM_MODEL`. Full list and meaning:
`docs/railway-deployment.md`.

## 3. Run and test locally

```bash
docker start bytan-v2-db        # Postgres 16 on 127.0.0.1:55440, dbs bytan_v2 and bytan_v2_test
cd server && env -u DATABASE_URL <python> -m alembic upgrade head
cd server && env -u DATABASE_URL <python> -m uvicorn bytan.main:app --reload --port 8010
cd frontend && BYTAN_API_PROXY_TARGET=http://localhost:8010 npx vite --port 5180
cd server && env -u DATABASE_URL <python> -m pytest -q -o addopts=""     # 228 passed
cd frontend && npx vitest run && npx tsc -b --noEmit && npx eslint src    # 87 passed
```

`<python>` is any 3.12+ venv with `server/requirements.txt` (the owner's is
`backend/.venv/bin/python`). **Always `env -u DATABASE_URL`**: in this repo `DATABASE_URL` points at an SSH
tunnel to an old production database. `server/bytan/config.assert_local_db` refuses anything but the local
container outside production, and refuses ports 5433 and 55432 everywhere.

**GitHub Actions are disabled on purpose** (owner's decision). Run the tests above yourself before every
merge and paste the summary lines into the PR body.

## 4. Done (PRs into the new `main`, 2026-11-12/13)

| PR | What |
|---|---|
| #115–#118 | Deploy `server/` on Railway + Vercel: socket tickets, legacy SDU callback, platform DB URLs, `$PORT`, start-command shim |
| #119 | SDU-only sign-in in production; SDU sign-in survives the transcript endpoint's 502 |
| #121 | SDU redirects twice with one `state`: a used state stays valid 60 s for the same browser |
| #122 | Review fixes: ticket out of URLs (first frame instead), raced first sign-in recovers |
| #123 | Profile skips SDU section calls; one course's section 502 no longer fails a request |
| #124 | Full transcript: semesters, credits, ECTS, grade points, estimated GPA, taken electives (`selected_course_code`) |
| #125 | Courses carry semester, year, ECTS, hours, elective group; SDU `requisites` parsed into prerequisites |
| #126 | One WebSocket per chat reused for every turn; Markdown rendering of answers |

Earlier on the same branch (before it became `main`): redesign (landing, auth, workspace, timetable on
SDU periods P1 08:30 … P13 20:30–21:20, profile, custom animated icons, light/dark themes), chat URLs
`/<uuid>`, no query parameters in URLs (SDU notices travel in a one-shot `bytan_notice` cookie),
stale-while-revalidate SDU cache (`SwrCache`: personal data per SDU session 300 s, sections shared per
course 120 s, stale up to 1800 s, single-flight), model call settings above, Alembic + Postgres + JWT.

Research report on AI chat practices and what to adopt: `docs/reports/ИИ чат ассистенты практики 2026.md`
(notes in `docs/research_notes/`).

## 5. To do next (in priority order)

1. **Verify on prod with a real SDU account** (needs the owner): chat answers, prerequisites shown on
   course cards (`requisites` label format is assumed from sdu-platform's parser — codes or course titles;
   unreadable labels keep eligibility `None`), transcript semesters, one `ws` per chat in DevTools.
2. **SDU Platform 502s** (fix in the sdu-platform project, not BYTAN): `/api/integrations/v1/transcript`
   and `/api/courses/sections/{code}` for CSS410, CSS483, MDE172 answer 502. Until fixed those courses
   have no sections and cannot be placed in a timetable. Consider showing "sections unavailable" on such
   courses in the UI (server already logs `sections unavailable for …`).
3. **Context for the model** (`server/bytan/assistant/agent.py`): it sees only the last 8 messages as
   text. Add a compact server-built state block (built variants, saved plan, preferences, earlier tool
   results) after the history; record question-card answers with their labels. See the research report §
   "Контекст".
4. **Tool argument validation**: `agent._args` turns malformed JSON into `{}` silently; validate with the
   tool's schema and return the error to the model (1–2 retries).
5. **Post-check of model text**: every course code / number / time in the answer should appear in that
   turn's tool results; otherwise fall back to a template.
6. **Evals**: 20–50 scripted conversations on the synthetic fixtures, tool-trajectory checks, run 3× each.
7. **Railway start command**: the service's saved Start Command is `uvicorn app.main:app --port 8000`
   (old backend) and overrides `Dockerfile.api` `CMD` and `railway.toml`. `server/app/main.py` is a shim
   re-exporting `bytan.main:app`. Clear the command in Railway → api → Settings → Deploy, then delete
   `server/app/`.
8. **Review leftovers (optional)**: SDU state reuse window allows a narrow login-fixation path (limit to
   one reuse with a different code); repeated callbacks leave an unused session row; chat socket is
   hard-wired to `wss://api-bytan.javazhan.tech` in production builds, so Vercel previews have no chat.
9. **Owner wanted later**: redo the landing page and the icons on the auth page.
10. Cleanup: `.env.production.example` still describes the deleted EC2 setup (the repo's secrets hook
    blocks edits to `.env*` files — the owner must edit it); `backend/` can go once nobody needs it.

## 6. Traps

- **Merging = deploying.** Railway and Vercel both follow `main`.
- Repo hooks (`.claude/hooks/`): block commits on `main`, force pushes in commands mentioning `main`, and
  any command or staged change naming `.env*`. They no longer block merging: agents merge their own PRs
  (`gh pr merge --squash --delete-branch`; merge commits are disabled on the repo) once the checks pass and
  the independent review is clean. Branch from `origin/main` for each change: squash merges make old
  branches conflict.
- Never print secrets: read Railway variables with `railway variables --service api --kv` and redact;
  `BYTAN_LLM_API_KEY` is sealed. Never print `DATABASE_URL`.
- `railway service scale` and similar ignore `--project` for the service lookup: link the project in a
  scratch directory first.
- React StrictMode runs effect cleanups right after mount: never close the chat socket in an unmount
  cleanup while a turn is running (see `useChatStream.ts`).
- Docker Desktop on the owner's Mac sometimes stops; the test DB then fails every test with connection
  errors — `open -a Docker && docker start bytan-v2-db`.
- Course backlog and Jira: see `CLAUDE.md` §3. Deliverables in English.
