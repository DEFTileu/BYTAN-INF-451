# Redesign + rewrite — shared brief for every agent

Branch `codex/redesign-rewrite`, worktree `/Users/tileuzhan/vsCode/BYTAN-INF-451/.claude/worktrees/redesign-rewrite`.
Several agents work in this one worktree **at the same time**. Rules:

1. Edit **only the files you own** (table below). If you need a change in a file you don't own,
   say so in your report instead of editing it.
2. Never run `git commit`, `git checkout`, `git stash`, `git reset` or anything that touches other
   files. The lead commits.
3. No new npm or pip dependencies.
4. Report the literal last lines of your checks (`tsc`, `vitest`, `pytest -o addopts=""`). A check
   you did not run is reported as "not run", never as passing.

## Design reference

The approved mockups are in `docs/redesign/mockups/` (HTML with inline styles and a small JS
class per file). Match them: layout, spacing, copy, colours, states, motion.

- `Desk.dc.html` — desktop workspace, every scene (`scene` = tools, stream, empty, variants,
  conflict, saved, error, profile) and the collapsible sidebar.
- `Phone.dc.html` — mobile (`scene` = tools, stream, empty, day, week, conflict, saved, error,
  history, profile).
- `Landing.dc.html`, `Auth.dc.html` — landing and sign-in/sign-up.
- `Icons.dc.html` — the icon set (already implemented, see below).

Translate inline hex colours to tokens: `#17141F`→`fg`/`ink`, `#5F5B6B`→`fg-muted`,
`#6B6778`→`fg-subtle`, `#9A96A8`→`fg-faint`, `#4A4657`→`fg-2`, `#E4E2EC`→`line`,
`#EEEDF3`→`line-2`, `#DCDAE5`→`line-strong`, `#F1F0F5`→`muted`, `#F6F6F9`→`bg`,
`#FBFBFD`/`#FAFAFC`→`surface-2`, `#FFFFFF`→`surface`, `#773AE2`→`accent`, `#5B24C2`→`accent-ink`,
`#18042F`→`brand`, green `#2F7D3A`→`success`, `#8A5300`/`#FBF0D8`→`warning`/`warning-bg`,
`#B42318`/`#8C1D13`/`#FDECEC`/`#F3C6C2`→`danger`/`danger-ink`/`danger-bg`/`danger-line`.
Course tones: use `lib/tone.ts` (`toneOf(code, plan)` → `var(--color-cN…)`), never hex.

## Already done (use, don't rewrite)

| Path | What |
|---|---|
| `frontend/src/index.css` | Tailwind v4 tokens (`bg-surface`, `text-fg-muted`, `border-line`, `bg-c1-bg` …), dark theme, motion classes: `anim-rise anim-land anim-fade anim-word anim-caret anim-spin anim-shimmer anim-pulse-once anim-dialog anim-sheet anim-drawer anim-swap slide press press-soft`, icon animation CSS |
| `frontend/src/components/icons/Icon.tsx` | `<Icon name="send" size={18} />` — 22 icons, animated |
| `frontend/src/components/ui/primitives.tsx` | `Button` (primary/ink/secondary/ghost/danger; sm/md/lg), `IconButton` (label required), `Tag`, `Segmented` (sliding pill) |
| `frontend/src/components/ui/BrandMark.tsx` | the logo. In every page header put `<BrandMark data-bi="tMark" />` + `<span data-bi="tWord">BYTAN</span>` — the launch animation (features/boot-intro, keep untouched) lands on them |
| `frontend/src/api/types.ts`, `api/http.ts`, `api/queries.ts` | the contract, `api()`, `socket()` chat WebSocket, React Query hooks |
| `frontend/src/lib/periods.ts`, `lib/tone.ts`, `lib/cn.ts`, `hooks/useTheme.ts` | SDU periods (P1 08:30 … P13 20:30–21:20), course colours, class merge, theme |
| `frontend/src/features/auth/{authContext,useAuth,AuthProvider}.ts(x)`, `routes/` , `App.tsx` | auth state + routes `/`, `/chat/:chatId`, `/login`, `/register` |
| `frontend/src/features/timetable/types.ts` | `TimetablePaneProps` — the pane's contract |
| `server/README.md`, `server/bytan/schemas.py` | **the HTTP + SSE contract** |
| `server/bytan/{config,db,catalog,main}.py`, `data/demo.json` | settings, ORM tables, in-memory catalog + `Student`, app factory (auto-includes `bytan.routes.<name>.router`) |

## Ownership

| Agent | Owns (create/edit only these) |
|---|---|
| **B1 core API** | `server/bytan/security.py`, `routes/auth.py` (not the SDU part), `routes/me.py`, `routes/courses.py`, `server/tests/conftest.py`, `tests/test_auth.py`, `tests/test_me_courses.py` |
| **B2 domain** | `server/bytan/domain/*.py`, `routes/plan.py`, `tests/test_domain_*.py`, `tests/test_plan_routes.py` |
| **B3 assistant** | `server/bytan/assistant/*.py`, `routes/chats.py`, `tests/test_assistant*.py`, `tests/test_chats.py` |
| **B4 SDU sign-in** | `server/bytan/sdu_platform.py`, `routes/sdu.py`, `tests/test_sdu.py` |
| **F1 landing + auth** | `frontend/src/features/landing/**`, `frontend/src/features/auth/AuthPage.tsx` + new files under `features/auth/` except the three provided ones |
| **F2 workspace + chat** | `frontend/src/features/workspace/**`, `frontend/src/features/chat/**` |
| **F3 timetable** | `frontend/src/features/timetable/**` except `types.ts` |
| **F4 profile** | `frontend/src/features/profile/**` |

## Backend shared signatures (B2 implements, B3 and B1 call)

```python
# bytan/domain/periods.py
EARLY_CUTOFF = "10:30"
def to_minutes(hhmm: str) -> int
def period_span(start: str, end: str) -> tuple[int, int]   # (first 0-based, count)

# bytan/domain/conflicts.py
def find_conflicts(sections: list[Section]) -> list[Conflict]          # same weekday, [start,end) overlap

# bytan/domain/eligibility.py
def check_course(course: Course, student: Student, planned: set[str]) -> CourseCheck
def check_selection(section_ids: list[str], cat: Catalog, student: Student) -> PlanCheck

# bytan/domain/timetable.py
def build_variants(courses: list[Course], prefs: Preferences, limit: int = 3) -> BuildResult

# bytan/domain/recommend.py
def recommend(student: Student, cat: Catalog, limit: int = 5) -> list[Recommendation]
```

`security.py` (B1) exposes `current_account(request, db) -> Account` (FastAPI dependency, 401 when
signed out) and `start_session(response, db, account)`; B3/B4 import them. Until B1 lands, B3/B4
tests may build sessions through `/api/auth/register` with the TestClient.
