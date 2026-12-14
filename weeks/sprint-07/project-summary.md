# BYTAN — project summary

What the team delivered over the seven sprints of INF 451, Fall 2026. Counts come from
`git log origin/main` on 2026-11-26 (head `ba5a4fc`, PR #152). “Changes” are squash commits on
`main`; 130 of the 151 carry a pull request number.

## 1. What BYTAN is

A web app for an SDU student during course registration. One screen: a chat assistant on the
left and the semester plan on the right. BYTAN reads the student’s own SDU data read-only, checks
eligibility, prerequisites, credits and clashes, builds a timetable without clashes, and hands
over a registration checklist. **The student registers in the SDU portal themselves; BYTAN never
submits anything there** (`CLAUDE.md` §1, §4.6).

Production: `https://bytan.javazhan.tech` (frontend, Vercel) and `https://api-bytan.javazhan.tech`
(API, Railway).

## 2. Delivery by sprint

| Sprint | Deadline | Changes | Delivered |
|---|---|---|---|
| 1 | 18–20.09 | 3 | Agent rules, team roster, processed syllabus and week-1 practice, brief, architecture and backlog |
| 2 | 02.10 | 57 | Register/login, sign-in with SDU Platform (OAuth), SDU transcript and sections adapter, course catalog with eligibility and filters, week calendar on SDU 50-minute periods, preference profile, first assistant prototype, Sprint 2 hand-in |
| 3 | 16.10 | 22 | Live assistant with streaming, saved chats, guided questions, live SDU transcript, missing-prerequisite links (BYTAN-22), credit-limit warning (BYTAN-23), boot intro |
| 4 | 30.10 | 13 | Server-side logout, seat-data freshness and refresh, cost and rate limits on the paid model, conflict alternatives (BYTAN-26), per-account preferences |
| 5 | 13.11 | 28 | Full rewrite: new `server/` (FastAPI + PostgreSQL + JWT sessions) and new UI, chat over one WebSocket per chat, DeepSeek V4.1 Flash via OpenRouter, move to Railway + Vercel, full transcript with GPA |
| 6 | 27.11 | 28 | Semester planner: deterministic planner core, SDU curriculum adapter, plan pane, planner assistant (14 tools), per-day time windows, plan preview, the v2 redesign and the timetable saved as an image (#152) |
| 7 | 11.12 | — | Integration, QA, documentation and defence (this package) |

Sources: Git history grouped by deadline; sprint calendar in `docs/backlog.md`.

## 3. The product on `main`

**Plan pane** (`frontend/src/features/plan/`):

- semester picker and registration status;
- credit bar “N / 41 · guide N”, where the guide is the account’s credit limit (21 by default);
- Undo, and seat refresh;
- required, registered, elective, added and candidate courses;
- electives chosen in place;
- course facts with the reason a course is locked;
- preferences;
- the timetable, with alternatives;
- diagnostics when no timetable fits;
- a repair card when a section fills up;
- a pinned Done bar;
- the registration checklist.

**Chat** (`frontend/src/features/chat/v2/`):

- the semester brief;
- “Checked by rules · N steps” trace;
- question cards (options, Skip, Continue);
- “What changed in the plan” chips;
- source cards;
- next-step buttons.

**Phone:** Chat and Plan tabs; the Plan tab counts open problems.

**Timetable image** (`frontend/src/features/plan/export/`):

- PNG in phone 4:5 or wide 16:9;
- period times, section numbers and rooms;
- download, copy or share;
- no name or student ID on the image.

**Assistant** (`server/bytan/assistant/`):

- 14 typed tools over the plan service (`tools_v2.py`);
- answers in Russian, Kazakh or English;
- codes, times, credits, seats and verdicts in every streamed sentence are checked against the
  server’s data (`facts.py`).

**Accounts:**

- SDU Platform OAuth with PKCE;
- email accounts for the demo data mode;
- 15-minute JWT access and a rotating refresh session.

## 4. Architecture

| Layer | Choice |
|---|---|
| Frontend | React 19 + TypeScript, Vite, React Router, TanStack Query, Tailwind CSS |
| Server | Python, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic |
| Database | PostgreSQL (`bytan` database on AWS RDS in production) |
| Model | `deepseek/deepseek-v4.1-flash` through OpenRouter, zero-data-retention providers only (`server/bytan/assistant/llm.py`) |
| Contract | `server/bytan/schemas.py` ↔ `frontend/src/api/types.ts`, mirrored by hand |
| Deploy | A merge to `main` deploys Vercel and Railway; migrations run before the new API goes live |

**Main rule: deterministic services decide, the model explains** (`CLAUDE.md` §4.3, ADR-0005).

- Eligibility, conflicts, timetable building, recommendations and the checklist live in
  `server/bytan/domain/`.
- That code is tested without any model call.

## 5. Design

- **Colours:** violet `#773AE2` for actions, cyan `#26C2FA` from the logo, ink `#18042F`.
- **Themes:** light and dark.
- **Type:** Fraunces (headings), Inter (text), JetBrains Mono (codes and times).
- **Logo:** `frontend/public/brand/`.
- **Redesign process:**
  - 17 desktop and phone frames were drawn first, then approved and ported in #152.
  - The frames covered: brief, elective, change applied, locked course, diagnostics, repair,
    alternatives, confirm, checklist, preview, export, the image itself, and four phone screens.
- **Rules:**
  - every screen has loading, empty, error and success states;
  - a clash is never shown by colour alone.
- **Note:** `docs/design-system.md` still describes the September palette; the code is the
  current source.

## 6. Numbers

| Measure | Value | How counted |
|---|---|---|
| Changes on `main` | 151 (130 with a PR) | `git log origin/main` |
| Frontend tests | `Tests  414 passed (414)` | `npx vitest run` |
| Server tests | `1350 passed, 35 skipped` | `pytest -q`; the 35 skips are live-model evals (need `BYTAN_LIVE_EVALS=1`) |
| Assistant scenarios | 37 scripted conversations | `server/tests/evals/scenarios/` |
| Code | 48,603 lines, 38 % tests | `.ts/.tsx/.py` in `frontend/src`, `server/bytan`, `server/tests`; data and `backend/` excluded |

## 7. Team

Roles from `AGENTS.md` §1:

| Member | Role |
|---|---|
| Nurdaulet Berdikul | Product Owner |
| Toleubek Yerassyl | Scrum Master |
| Tileuzhan Sairanbek | Developer, assistant, repository owner |
| Alpamys Naukan | Developer, conflicts and eligibility |
| Bakdaulet Omirzak | Developer, recommendations |
