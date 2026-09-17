# CLAUDE.md — BYTAN / INF 451

Working rules for any AI agent in this repository. Read this file first, then
`AGENTS.md` for who does what.

## 1. Context

- **Course:** INF 451 — Project Management Information System, SDU, Fall 2026.
- **Our sections:** lecture **04-N**, practice **15-P**.
- **Team:** BYTAN (5 students — see `AGENTS.md`).
- **Course project: CourseMate** — official title *Intelligent Course Registration Assistant*
  (topic #2). Goal and success criteria: `docs/project-brief.md`.
  A service that supports students during course registration by recommending appropriate
  courses and detecting possible timetable or prerequisite conflicts.
  Four capability areas: **recommendation system**, **schedule conflict detection**,
  **eligibility (prerequisite) checking**, **registration chatbot**.
- **Method:** Scrum. 7 sprint deliverables (25 %) + final project (20 %) + final
  presentation/exam (40 %) + seminar activity (15 %).

### External resources

| What | Link |
|---|---|
| Trello board (BYTAN) | https://trello.com/b/6Ga8sBtp/bytan |
| Grading sheet | https://docs.google.com/spreadsheets/d/1ugaDfqwvUCnsWtuKB8OvkZLSd0gDhKaOfEVJVzf2Mvc/edit?gid=884893187#gid=884893187 |
| **Our user-story sheet (BYTAN)** | https://docs.google.com/spreadsheets/d/1ESr--O2f3eqb9-60THlUHsBDp0n42Z8FidnnsC8jBNQ/edit?gid=0#gid=0 |
| Course materials (Drive) | https://drive.google.com/drive/folders/16K14MloBo7lErvVuj0ao7IM2xSVVcOf_ |
| User story template | https://docs.google.com/spreadsheets/d/1Be7j8iUMkOoLqofL102YvYBFXpK7zNkh/edit?usp=sharing&ouid=107431048622011300376&rtpof=true&sd=true |

## 2. Repository layout

```
CLAUDE.md              # this file — rules for agents
AGENTS.md              # team roster, roles, agent playbooks
docs/
  syllabus.md          # PROCESSED syllabus — read this
  INF 451 syllabus.pdf # original, archive only
  project-brief.md     # our project scope: goal -> EPICs -> stories
  backlog.md           # snapshot of the Google Sheets user-story backlog
  lectures/
    README.md          # index of processed materials + how to add a new one
    week-XX-*.md       # PROCESSED lectures/practices — read these
  raw_lectures/        # original .pptx/.pdf — archive only
scripts/
  extract_material.py  # .pptx/.pdf -> text dump, used only when processing a new file
weeks/                 # per-sprint deliverables we hand in
```

## 3. The lecture rule (most important)

**Never read `.pdf` or `.pptx` from `docs/` during normal work.** They are heavy, they burn
context, and they are already processed.

- Need course content → read `docs/lectures/*.md` and `docs/syllabus.md`.
- A new lecture arrives → put the original in `docs/raw_lectures/`, run
  `python3 scripts/extract_material.py "<file>"`, write the processed `.md` into
  `docs/lectures/`, update `docs/lectures/README.md`. Full procedure is in that README.
- If a fact is missing from the processed file, fix the processed file — do not work around it
  by re-reading the binary every time.
- Processed files must stay faithful: keep definitions, template columns, deadlines, grading
  rules and links verbatim; never invent content; mark image-only slides as such.

## 4. Trello (MCP) rules

The Trello MCP server must be connected for **every** team member — the board is the graded
artifact, not this repo. If the Trello MCP tools are not available in your session, say so and
stop instead of guessing board state; ask the user to connect it
(`claude mcp add` on their machine / connector settings in the desktop app).

- Board: **BYTAN** — https://trello.com/b/6Ga8sBtp/bytan
- Before creating anything: **list boards → lists → cards first**. Never assume a list name or
  card exists.
- One Trello card = one user story. Card title = `#<story-id> <story_title>`.
- Card description must carry the full user story template from week 01
  (`docs/lectures/week-01-practice-01.md`): description, estimation, HC/HV classification,
  user role, pre-requirements, QA test, responsible person, iteration, deadline.
- Assign a member and a due date on every card — the sprint deliverable is graded on this.
- Moving a card between lists is a status change; do it only when the human says the work is
  done, never as a side effect of writing code.
- Do **not** delete cards or lists. Archive only when explicitly asked.
- Keep the board and `weeks/sprint-XX/` in sync: whatever is on the board must exist in the
  sprint document and vice versa.

## 5. Spreadsheets (user-story backlog, grading sheet)

Our backlog lives in Google Sheets, not in this repo. Agents can work with it two ways:

- **Local file (preferred for editing):** `File > Download > Microsoft Excel (.xlsx)` into
  `docs/`, then the agent reads/edits it directly (openpyxl / pandas). Re-upload manually.
- **Read-only via the browser:** the sheet is private, so `curl` gets HTTP 401. Use the
  Claude-in-Chrome tools with the owner's logged-in session. Do **not** type into the live sheet
  without an explicit instruction - it is shared and edits are immediate.

`docs/backlog.md` is a Markdown snapshot of the sheet. Read it first; re-sync it (and update the
"Last synced" date) whenever the sheet changes. The sheet stays the source of truth.

Column format and the HC/LC priority legend are documented in `docs/backlog.md`.

## 6. Deliverable rules

- Every sprint deliverable lives in `weeks/sprint-XX/` as Markdown (plus exported PDF/XLSX if
  the instructor asks for one).
- Scope is always written top-down: **Project goal → EPIC → User Story → Feature** (week 01).
- Estimations use the template's `x / range` form and one of HC&HV / LC&HV / HC&LV / LC&LV.
- Deliverables are written in **English** (course language). Chat with the team may be in
  Russian/Kazakh; the artifacts are not.
- Deadlines and grading: cross-check `docs/syllabus.md` and the grading sheet before promising
  a date. Never fabricate a deadline that is not in a source.

## 7. Working rules for agents

- Do the task that was asked. If a course requirement conflicts with the request, say so in one
  or two sentences and continue.
- Cite the source of a course claim as `docs/lectures/week-01-practice-01.md:LINE` — if it is
  not in a processed file or the syllabus, it is not a course fact.
- Academic integrity: we must be able to defend every deliverable in front of the instructor.
  Produce work the team understands; no filler text that nobody can explain.
- Instructor communication happens only through university Gmail (course policy). Agents draft
  such email, they never send it.
- **SDU data:** the project runs on real registration data from the SDU portal. Only our own
  accounts, anonymized before it enters git, never a portal credential or session token in the
  repo, and always a synthetic fixture so the demo works without live access. Full rules in
  `docs/project-brief.md`.
- Never commit credentials or personal data of other students.

## 8. Git

- Branch from `main`, one branch per story: `story/<id>-<short-title>`.
- Commit messages: `<area>: <what changed>` — e.g. `sprint-01: add product backlog`.
- Commit or push only when a human asks.
