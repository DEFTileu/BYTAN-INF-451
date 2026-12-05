# BYTAN server (rewrite)

A small FastAPI app that replaces `backend/`. Goals: fast, few layers, readable in one sitting.

- **PostgreSQL, own schema.** `BYTAN_DB_URL`, default the local container `bytan-v2-db`
  (`postgresql+psycopg://bytan:bytan@127.0.0.1:55440/bytan_v2`). Schema changes go through
  Alembic (`migrations/`), run only against that local database. It never reads `DATABASE_URL`
  (in this repo that points at an SSH tunnel to the production database).
- **JWT sessions.** A 15-minute HS256 access token in the `bytan_access` cookie (`sub`, `sid`,
  `jti`, `iss`, `typ`) and a rotating opaque refresh token in `bytan_refresh` (path `/api/auth`),
  stored only as a hash in `auth_sessions`. Logout revokes the session at once.
- **SDU session, the old design.** PKCE verifier encrypted with Fernet in `sdu_oauth_states`,
  browser nonce stored only as a hash, the SDU token encrypted in `sdu_sessions` and bound to the
  auth session. SDU students read their catalog, profile and transcript live through it. Cache
  (`sdu_live.SwrCache`, process-local, stale-while-revalidate): personal data (course list, transcript,
  profile) is keyed by SDU session and fresh for `SDU_CACHE_SECONDS` (300); sections are keyed by course
  code and shared by all students (fetched with the requester's token, only shared fields cached), fresh
  for `SDU_SECTIONS_FRESH_SECONDS` (120). After the fresh window an entry is served stale for
  `SDU_STALE_SECONDS` (1800) more while one background refresh runs (a failed one keeps the stale value);
  older than that it loads synchronously. Concurrent misses on a key share one SDU call. LRU caps:
  `SDU_PERSONAL_CACHE_MAX` (1024 sessions), `SDU_SECTIONS_CACHE_MAX` (512 courses); email accounts use the demo catalog in `bytan/data/demo.json`.
- **Rules decide, the LLM explains.** Eligibility, conflicts, timetables and recommendations are
  pure functions in `bytan/domain/` and are tested without a model. The assistant only calls them.
- **Works offline.** Without `BYTAN_LLM_API_KEY` (or `OPENROUTER_API_KEY`) the assistant uses a keyword router
  (`assistant/fallback.py`) that calls the same tools and writes templated answers.
- **Model calls (OpenRouter).** Thinking off (`reasoning.effort: none`); `provider` = `require_parameters`,
  `zdr`, `data_collection: deny`, `ignore: [deepseek]` (DeepSeek's own endpoint stores data in the PRC);
  `session_id` = chat id so a chat stays on one provider and its prompt prefix stays cached. No
  `provider.order`/`sort` (they disable that routing). If the model call fails before any output, the
  keyword router answers the turn. Each call logs one `llm_call` line (tokens, cached tokens,
  reasoning tokens, cost, provider, TTFT, total ms; total includes our own WebSocket sends, it is not
  pure model time) and each turn one `llm_turn` line; no message text.

## Layout

```
server/
  requirements.txt
  bytan/
    main.py            create_app(): routers, flat error shape, startup settings check
    config.py          Settings from env (BYTAN_DB_URL, BYTAN_LLM_API_KEY, BYTAN_LLM_MODEL
                       [default deepseek/deepseek-v4.1-flash],
                       SDU_CLIENT_ID, SDU_CLIENT_SECRET, SDU_REDIRECT_URL, COOKIE_SECURE)
    db.py              SQLAlchemy 2 engine (Postgres), Session dependency, ORM tables
    security.py        scrypt passwords, JWT access + rotating refresh sessions, current_auth dep
    sdu_crypto.py      Fernet cipher for SDU tokens and PKCE verifiers
    sdu_live.py        live SDU catalog, profile, transcript through the student's token, cached
    data_source.py     get_catalog / get_student: live for SDU sessions, demo for email accounts
    catalog.py         load demo.json -> Course/Section objects; get_course, list_courses, section index
    schemas.py         THE CONTRACT (done; do not rename fields)
    domain/
      periods.py       SDU periods: P1 08:30-09:20 ... P13 20:30-21:20; to_minutes, period_of
      eligibility.py   check_course, check_selection
      conflicts.py     find_conflicts(sections)
      timetable.py     build_variants(courses, prefs) -> top 3 Variants
      recommend.py     recommend(student, catalog)
      course_filter.py offered_courses, catalog_notices, filter_courses, filter_options: the catalog page's rules
    assistant/
      tools.py         13 tools; each returns (status, note, card|None) and calls domain
      llm.py           OpenRouter streaming client (httpx), tool-calling
      agent.py         run_turn(...) -> async iterator of SSE events
      fallback.py      keyword intents (en/ru/kk) -> tool sequence + templated text
    routes/
      auth.py  me.py  courses.py  catalog.py  plan.py  chats.py  sdu.py
  tests/
```

## Endpoints (all JSON, prefix `/api`; cookies `bytan_access` + `bytan_refresh`, or `Authorization: Bearer`)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /health | | `{"ok": true}` |
| GET | /api/auth/methods | | SignInMethods |
| POST | /api/auth/register | Credentials | Me (sets cookie). 409 if email taken, 422 for an invalid email or an SDU email |
| POST | /api/auth/login | Credentials | Me (sets cookie). 401 on bad credentials |
| POST | /api/auth/refresh | | 204, rotates the refresh token. 401 `refresh_invalid` |
| POST | /api/auth/logout | | 204, revokes this session |
| POST | /api/auth/logout-all | | 204, revokes every session of the account |
| GET | /api/auth/me | | Me, 401 when signed out |
| GET | /api/auth/sdu/start | | 302 to SDU Platform (404 when not configured) |
| GET | /api/auth/sdu/callback | | 302 to `/` after importing profile + transcript |
| GET | /api/me/profile | | Profile |
| PATCH | /api/me | MeUpdate | Me |
| PUT | /api/me/preferences | Preferences | Preferences |
| GET | /api/courses?q= | | Course[] (with sections) |
| GET | /api/courses/{code} | | Course, 404 |
| GET | /api/catalog?q=&credits=&weekday=&kind=&department=&elective_group= | | CatalogView: the courses of the planned semester, filtered (see below) |
| POST | /api/plan/check | PlanCheckRequest | PlanCheck |
| POST | /api/plan/build | BuildRequest | BuildResult |
| GET | /api/recommendations | | Recommendation[] |
| GET | /api/chats | | ChatSummary[] newest first |
| POST | /api/chats | ChatCreate | Chat |
| GET | /api/chats/{id} | | Chat, 404 for another account's chat |
| PATCH | /api/chats/{id} | ChatRename | ChatSummary |
| DELETE | /api/chats/{id} | | 204 |
| WS | /api/chats/{id}/ws | SendMessage (first frame) | `{event, data}` frames, see below |
| PUT | /api/chats/{id}/plan | SavePlan | SavedPlan |
| POST | /api/plan/preview?term= | PlanOpsRequest (`expected_version` ignored) | PlanOpsResult: what `/api/plan/ops` would answer, nothing stored (no version, no history step) |

For a fresh planner chat, create it with `POST /api/chats` and `{"isolated_plan": true}`.
The create and read responses identify these chats with `isolated_plan: true`. Use
`/api/planner/chats/{id}/plan` and its subroutes for semester-plan requests and
`/api/planner/chats/{id}/ws` for the v2 socket. The socket ticket is still issued by
`POST /api/chats/{id}/socket`. Each isolated chat starts a separate plan per term from
the current curriculum and portal registrations, with fresh preferences and undo history.
An unknown or foreign chat ID returns 404. Chats created without the flag keep the original
account plan, as do standalone `/api/plan` requests. Isolated plans and history use separate
tables from account plans. The dedicated routes prevent newer clients from writing account
plans through a server version that predates chat isolation.

Errors: `{"error": "<code>", "message": "<plain sentence>"}` with the right status. Auth codes:
`unauthenticated`, `token_expired` (refresh, then retry once), `refresh_invalid`,
`sdu_session_expired` (sign in with SDU again), `sdu_unavailable`.

Per-day time windows. `PlanPreferences.day_windows: DayWindowPref[]` (`day`, `earliest_start`, `latest_end` as
`HH:MM` or null, `hard`, `bias` `early|late|null`), at most one per day. The `set_preferences` op takes
`day_windows: DayWindowInput[]` (same fields, times free-form like `TimeInput`: `10`, `10.30`, `10:30`), replacing the
whole list (a day listed twice keeps its last entry), and `clear` accepts `"day_windows"`. A window with
`earliest_start` later than `latest_end` is rejected as `invalid_time`. Per bound: a day's own window bound replaces the
plan-wide `earliest_start` / `latest_end` for that day, and a bound the window leaves out falls back to the plan-wide
one (a window with only a `bias` changes no time). A hard window filters sections (the filter is named
`day_window:<weekday>`, like `free_day:<day>`; relaxation `kind: "day_window"`, `ref` the weekday); a soft one costs
`soft_early_start` / `soft_late_end` for that day only. `bias` is a small penalty (`early_bias` / `late_bias`, weight 1):
the periods by which a biased day's classes sit later (`early`) or earlier (`late`) than each course's own best pick on
that day, summed over all biased days and capped at 2 for the whole timetable. So it beats a gap period (1) but never
a free day (4) or an early start (3). A change to the wishes the timetable is scored on (free days, times, day windows,
gaps, instructors; not `interests`) rebuilds the timetable fresh, without the repair penalty of 5 per moved section;
pins and an up-to-date checklist still hold. Every other op keeps the placed sections where they are.

Course catalog page. `GET /api/catalog` reads the same curriculum data as the semester plan (the student's SDU
study plan, or `demo_v2.json` for email accounts) and answers `CatalogView`: `{program, total, courses: Course[],
filters: {credits, weekdays, kinds, departments, elective_groups}, notices}`. It lists the courses of the semester the
planner plans (`default_semester`), whether or not registration is open: its open and registered study-plan rows and
the available options of its open slots. Next to them comes whatever else the source lets the student take now: a row
or slot of another semester it offers Choose on, and any course it lists sections for. A course the student has passed
or is taking in another semester is never listed. The BYTAN registration window (admin) does not change the list. The
rule and the filters are `domain/course_filter.py`. Courses come by code, their sections lecture, practice, lab by
number, slots Monday to Saturday; before SDU opens registration they come without sections. Every query parameter is
optional and they combine with AND: `q` is part of a code or title (case-insensitive, at most 100 characters),
`credits` an exact number (0-99), `weekday` (`mon`..`sat`) keeps courses with at least one section meeting that day,
`kind` is `mandatory` or `elective`, `department` and `elective_group` are exact names (case-insensitive, at most 120
characters; blank means not set). An unknown or out-of-range value is a 422 `invalid`; nothing matching is an empty
`courses`, not an error. `total` and `filters` describe the listed courses before any filter, so the page can say
"3 of 11" and offer only values that exist. `filters.departments` is empty for SDU accounts (SDU publishes no
department); `filters.elective_groups` are the slot groups of the electives. There is no program filter: a `Course`
has no program, and the list is already the study plan of the student's own program, named in `program`. `notices`
says what the list cannot show: `electives_not_listed` (the source lists no options for an open slot yet),
`electives_unavailable` and `sections_unavailable` (a call to the source failed; these are not cached, so asking again
retries).

New email accounts are seeded with the demo student from `demo.json` (`student`: program, year,
credit limit, transcript, study plan) so every screen has data without SDU.

## Streaming a turn

Open a WebSocket to `/api/chats/{id}/ws` (same cookies; the Origin must match the host), send one
SendMessage as JSON. The server persists the user message, then sends `{"event": <name>, "data": <json>}`
frames and closes after `done` or `error`. Model text is forwarded as it arrives. Closing the socket
stops the turn and its model call. Auth failures come back as an `error` frame (`token_expired`:
refresh, then reconnect once).

| event | data | UI |
|---|---|---|
| `tool` | ToolTrace (same `id` first with `running`, then final status) | trace row: spinner then check / warning |
| `delta` | `{"text": "..."}` as the model writes it | appended to the answer, caret while open |
| `card` | Card | rich block under the text |
| `question` | Question | question card with options |
| `variants` | `{"variants": Variant[]}` | timetable pane updates |
| `done` | Message (the persisted assistant message) | replace the streaming bubble |
| `error` | ApiError | inline error with Retry; user message stays |

Card `data` shapes (keys the frontend reads):
- `plan`: `{courses: [{code,title,credits,kind,retake}], credits, credit_limit}`
- `course`: Course
- `locked`: `{code, chain: [{code, state: "passed"|"planned"|"locked", grade?}]}`
- `recommend`: `{items: Recommendation[], credits_after?, credit_limit}`
- `conflict`: `{conflicts: Conflict[], suggestion?: {section_id, label, seats_left}}`
- `preferences`: Preferences
- `variants`: `{variants: Variant[]}`
- `saved`: `{variant: Variant}`
- `missing_data`: `{what: "transcript"}`

## Assistant v2 (`BYTAN_ASSISTANT_V2`)

The agent that works on the server-side semester plan (spec `docs/plans/semester-planner-agent.md` §8).
Off by default: with the flag off nothing above changes. `BYTAN_ASSISTANT_V2=true` switches the chat socket and
`GET /api/chats/{id}` to v2. Model parameters: `BYTAN_ASSISTANT_TEMPERATURE` (0.2), `BYTAN_ASSISTANT_MAX_TOKENS` (700).

```
assistant/
  contract.py      v2 socket frames, SendMessageV2, question purposes, source cards
  turn_v2.py       one turn: click, greeting or text (model loop, sentence-gated streaming), the turn log line
  tools_v2.py      the 14 tools over PlanService, validated, {status, note, data}
  facts.py         the fact check: facts from server data, sentence splitter, one check per rule
  cards.py         source cards (at most two; a locked course always gets its card)
  questions.py     questions with a purpose; the server builds the options
  clicks.py        click -> PlanService operation -> template reply; the greeting brief
  context.py       the <state> block and the history window
  templates.py     language detection, every server-written sentence in ru / en / kk (kk needs review)
  fallback_v2.py   keyword router for turns with no model
  runtime.py       Env (db, account, curriculum loader, model) and TurnState
  prompts/system_v2.md   the static system prompt and its examples
tests/evals/       offline evals: YAML scenarios + a scripted model (live layer: BYTAN_LIVE_EVALS=1)
```

Client frames: `{"term_id": "s5", "text": "..."}` or `{"term_id": "s5", "action": {"question_id", "option_ids"}}`.
`question_id` is `<purpose>` or `<purpose>:<ref>` as the server sent it in the question; `greeting` asks for the
term's opening brief (a new chat, or the first visit to a term). Server frames:
`{"event", "turn_id", "seq", "data"}` with events `tool`, `plan` (`{term_id, version, view}` after every change),
`delta`, `card`, `question`, `ui` (`{action: "show_timetable"}`), `done` (MessageV2), `error`.

## Run

```
docker run -d --name bytan-v2-db -e POSTGRES_USER=bytan -e POSTGRES_PASSWORD=bytan \
  -e POSTGRES_DB=bytan_v2 -p 127.0.0.1:55440:5432 postgres:16-alpine
docker exec bytan-v2-db psql -U bytan -d bytan_v2 -c "CREATE DATABASE bytan_v2_test"
cd server
env -u DATABASE_URL <venv>/bin/python -m alembic upgrade head
env -u DATABASE_URL <venv>/bin/python -m uvicorn bytan.main:app --reload --port 8010
env -u DATABASE_URL <venv>/bin/python -m pytest -q -o addopts=""
```

Settings: `server/.env.example`. In production `BYTAN_ENV=production` refuses to start with a
development JWT secret, or with SDU configured and no `BYTAN_SDU_SESSION_KEY`.

### Administrator access

An operator provisions an existing account by adding its immutable BYTAN account ID
(the `id` in its signed-in `GET /api/auth/me` response) to the comma-separated server
setting `BYTAN_ADMIN_ACCOUNT_IDS` and restarting the API. Verify the intended account
before granting access. An empty list grants no access. Remove an ID and restart to
revoke access for existing sessions. Every `Me` response includes `is_admin: boolean`.

| Method | Path | Request | Success response |
|---|---|---|---|
| GET | /api/admin/courses?q= | Optional code or title substring | Array of `{code, title, credits}` |
| PATCH | /api/admin/courses/{code} | Title and/or credits | Updated `{code, title, credits}` |
| GET | /api/admin/registration-window | | `{is_open: boolean}` |
| PUT | /api/admin/registration-window | `{is_open: boolean}` | Stored value in the same shape |
| GET | /api/admin/demo-data | | `{enabled: boolean}` |
| PUT | /api/admin/demo-data | `{enabled: boolean}` | Stored value in the same shape |
| GET | /api/admin/users | | Array of `AdminUser`, newest account first |
| GET | /api/admin/users/{id} | | `AdminUserDetail` (404 for an unknown ID) |

All admin routes require a session (401) and administrator access (403). PATCH accepts an
existing code (404 for unknown codes), a trimmed title of 1–200 characters and integer
credits from 0 through 99. Empty edits, null values and unknown fields return 422.
Only fields supplied in a PATCH override future source metadata. The SDU picker uses the
administrator's own curriculum, including its elective options. Email accounts use both
demo catalogs. Overrides apply across accounts wherever the course already appears.
Transcript results, course membership, seats and sections come from their original sources.

The BYTAN registration window defaults to open. Closing it makes the semester planner
show its terms in preview mode. Reopening it restores live mode only for terms offered
by the student's source. Students can keep planning in preview.

The global demo-data feature toggle (`GET/PUT /api/admin/demo-data`) defaults to off.
When enabled, every account (including SDU accounts) reads BYTAN's demo catalog, profile,
semester curriculum, and assistant data without calling SDU Platform. Every `Me` response
includes `demo_data: boolean` (always `true` for email accounts, and `true` for SDU
accounts while the toggle is enabled). Demo-mode semester and chat plans for SDU accounts
are isolated in separate rows (`demo = true`) and SDU account preferences and studies are
not mutated while demo mode is active, so turning the toggle off restores each SDU
student's real plan and SDU data unchanged. All admin settings are stored in BYTAN's
PostgreSQL database. BYTAN never submits changes to SDU.

The user routes are read-only and use rows BYTAN already stores; nothing extra is tracked.
`AdminUser` is `{id, email, first_name, last_name, source, program, year, created_at,
last_active_at, chats, messages, plan_steps}`: `messages` counts messages the student sent,
`plan_steps` counts kept undo-log steps (at most 20 per plan), and `last_active_at` is the latest
session refresh, sent message or plan save, or null. `AdminUserDetail` is `{user, chats, plans,
activity}`: `chats` is `[{id, messages, updated_at}]`, newest first; `plans` is `[{term_id,
chat_id, demo, version, updated_at, steps}]` where `chat_id` is null for the semester plan,
`demo` is `true` for SDU demo-mode plans, and `steps`
are `LastStep` objects, oldest first; `activity` is up to 100 `{kind: "sign_in" | "message", at,
chat_id}` entries, newest first. Undo-log rows are rewritten on every plan save, so steps carry no
time of their own. Message text, chat titles (BYTAN names a chat after its first message),
transcripts and LLM usage are not exposed; LLM usage is only logged, never stored.
