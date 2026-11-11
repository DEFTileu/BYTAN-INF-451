# BYTAN server (rewrite)

A small FastAPI app that replaces `backend/`. Goals: fast, few layers, readable in one sitting.

- **No Alembic, no migrations.** Tables are created with `Base.metadata.create_all` at startup.
- **Own database.** `BYTAN_DB_URL`, default `sqlite:///./bytan.db`. It never reads `DATABASE_URL`
  (in this repo that points at an SSH tunnel to the production database).
- **Catalog in memory.** Courses and sections load once from `bytan/data/demo.json` into dicts.
- **Rules decide, the LLM explains.** Eligibility, conflicts, timetables and recommendations are
  pure functions in `bytan/domain/` and are tested without a model. The assistant only calls them.
- **Works offline.** Without `OPENROUTER_API_KEY` the assistant uses a keyword router
  (`assistant/fallback.py`) that calls the same tools and writes templated answers.

## Layout

```
server/
  requirements.txt
  bytan/
    main.py            create_app(): routers, CORS off (same origin), startup create_all
    config.py          Settings from env (BYTAN_DB_URL, OPENROUTER_API_KEY, OPENROUTER_MODEL,
                       SDU_CLIENT_ID, SDU_CLIENT_SECRET, SDU_REDIRECT_URL, COOKIE_SECURE)
    db.py              SQLAlchemy 2 engine, Session dependency, ORM tables
    security.py        scrypt password hashing, session tokens (sha256 stored), current_account dep
    catalog.py         load demo.json -> Course/Section objects; get_course, list_courses, section index
    schemas.py         THE CONTRACT (done; do not rename fields)
    domain/
      periods.py       SDU periods: P1 08:30-09:20 ... P13 20:30-21:20; to_minutes, period_of
      eligibility.py   check_course, check_selection
      conflicts.py     find_conflicts(sections)
      timetable.py     build_variants(courses, prefs) -> top 3 Variants
      recommend.py     recommend(student, catalog)
    assistant/
      tools.py         13 tools; each returns (status, note, card|None) and calls domain
      llm.py           OpenRouter streaming client (httpx), tool-calling
      agent.py         run_turn(...) -> async iterator of SSE events
      fallback.py      keyword intents (en/ru/kk) -> tool sequence + templated text
    routes/
      auth.py  me.py  courses.py  plan.py  chats.py  sdu.py
  tests/
```

## Endpoints (all JSON, prefix `/api`; session cookie `bytan_session`, httpOnly, SameSite=Lax)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /health | | `{"ok": true}` |
| GET | /api/auth/methods | | SignInMethods |
| POST | /api/auth/register | Credentials | Me (sets cookie). 409 if email taken, 422 if not @sdu.edu.kz |
| POST | /api/auth/login | Credentials | Me (sets cookie). 401 on bad credentials |
| POST | /api/auth/logout | | 204 (clears cookie, deletes session) |
| GET | /api/auth/me | | Me, 401 when signed out |
| GET | /api/auth/sdu/start | | 302 to SDU Platform (404 when not configured) |
| GET | /api/auth/sdu/callback | | 302 to `/` after importing profile + transcript |
| GET | /api/me/profile | | Profile |
| PATCH | /api/me | MeUpdate | Me |
| PUT | /api/me/preferences | Preferences | Preferences |
| GET | /api/courses?q= | | Course[] (with sections) |
| GET | /api/courses/{code} | | Course, 404 |
| POST | /api/plan/check | PlanCheckRequest | PlanCheck |
| POST | /api/plan/build | BuildRequest | BuildResult |
| GET | /api/recommendations | | Recommendation[] |
| GET | /api/chats | | ChatSummary[] newest first |
| POST | /api/chats | ChatCreate | Chat |
| GET | /api/chats/{id} | | Chat, 404 for another account's chat |
| PATCH | /api/chats/{id} | ChatRename | ChatSummary |
| DELETE | /api/chats/{id} | | 204 |
| POST | /api/chats/{id}/messages | SendMessage | **text/event-stream**, see below |
| PUT | /api/chats/{id}/plan | SavePlan | SavedPlan |

Errors: `{"error": "<code>", "message": "<plain sentence>"}` with the right status.

New email accounts are seeded with the demo student from `demo.json` (`student`: program, year,
credit limit, transcript, study plan) so every screen has data without SDU.

## Streaming a turn

`POST /api/chats/{id}/messages` persists the user message, then streams. Each event is
`event: <name>\ndata: <json>\n\n`:

| event | data | UI |
|---|---|---|
| `tool` | ToolTrace (same `id` first with `running`, then final status) | trace row: spinner then check / warning |
| `delta` | `{"text": "..."}` a few words at a time | appended to the answer, caret while open |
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

## Run

```
cd server && ../backend/.venv/bin/python -m uvicorn bytan.main:app --reload --port 8000
../backend/.venv/bin/python -m pytest -q -o addopts=""
```
