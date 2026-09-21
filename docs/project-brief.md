# Project brief — BYTAN

Topic #2 for INF 451, team BYTAN. Scope is written in the week 01 top-down form
(`docs/lectures/week-01-practice-01.md`): **Goal → EPIC → User Story → Feature**.

> Naming note: this project was drafted under the working name *CourseMate*. The canonical name is
> **BYTAN**. Archived raw course materials and Git/Jira history keep the old word; nothing active
> should.

## Project title

- **Product name:** BYTAN
- **Official title (keep on every cover page and hand-in):** Intelligent Course Registration
  Assistant — INF 451 course project, topic #2, team BYTAN

## Project goal

Written in the form the lecturer used on slide 12 of Practice 1 — context, then one imperative
sentence:

> As an extension to the existing SDU student registration portal — **create an intelligent
> course registration assistant that recommends eligible courses and assembles a conflict-free
> timetable from the student's own study plan, transcript and personal preferences.**

Expanded, for the report and the defence:

BYTAN helps an SDU bachelor student get through the registration period without manual trial and
error. It reads the student's study plan, completed courses and the semester's course catalog,
decides which courses the student is actually eligible for and explains every refusal, then
searches all lecture (`N`) and practice (`P`) section combinations to produce complete timetables
that contain no time overlap and respect the student's preferences. A conversational assistant is
one entry point to all of it; the web UI is the other. The student makes the final decision and
registers in the SDU portal themselves — **BYTAN never submits anything on their behalf.**

### Success criteria (how we will prove the goal was met)

| Criterion | Target for the final demo |
|---|---|
| Eligibility | For the test student, every course is correctly marked eligible or locked, with the missing prerequisite named |
| Timetable | At least one complete conflict-free timetable is produced, or the blocking pair of sections is named when none exists |
| Explainability | 100 % of recommendations are shown with the reason they were recommended |
| Grounding | The assistant makes no course, section or eligibility claim that did not come from a deterministic tool result |
| Offline demo | The whole flow runs from the committed fixture, with no live portal access |
| Safety | Zero registrations submitted to the live SDU portal |

## EPICs

Mirrored in Jira as issue type *Эпик*.

| EPIC | Jira | Description | Owner |
|---|---|---|---|
| E1. Course recommendation | BYTAN-5 | Suggest courses that fit the student's program, completed courses, credit budget and interests | Bakdaulet Omirzak |
| E2. Schedule conflict detection | BYTAN-6 | Detect timetable overlaps between selected sections and propose alternatives | Alpamys Naukan |
| E3. Eligibility checking | BYTAN-7 | Verify prerequisites, co-requisites, credit limits and program rules before registration | Alpamys Naukan |
| E4. Registration assistant | BYTAN-8 | Conversational interface over E1–E3 that answers registration questions | Tileuzhan Sairanbek |
| E5. Data & catalog | BYTAN-9 | Course catalog, sections, timetable and student transcript data model | Toleubek Yerassyl |
| E6. Project management artifacts | BYTAN-10 | Backlog, sprint deliverables, board hygiene, final presentation | Nurdaulet Berdikul (PO), Toleubek Yerassyl (SM) |
| E7. Platform, accounts and registration flow | BYTAN-11 | Auth, application skeleton, registration cart and confirmation | Bakdaulet Omirzak |

## User stories

Stories exist in two places and must agree:

| Where | What it is |
|---|---|
| Google Sheets user-story sheet | the graded course artifact — all 14 template columns |
| Jira `BYTAN` | the board — status, assignee, branches, PRs |

Trello was dropped on 2026-09-18 by team decision; Jira is the only board.

Every story carries all 14 columns of the lecturer's template: `#story`, `story_title`,
`story description`, `story_estimation / range`, HC&HV / LC&HV / HC&LV / LC&LV, `User_role`,
`Pre-Requirements`, `QA Test`, `Responsible person`, `Iteration`, `Deadline`. The snapshot and the
list of gaps is [backlog.md](backlog.md).

User roles in this project: **Student**, **Academic advisor**, **Administrator**.

## Product boundaries

These are product decisions, not implementation details. Changing one is a scope change and needs
the Product Owner.

1. **BYTAN does not register anyone.** It produces a plan; a human presses the button in the SDU
   portal. Our own "register" story writes to **our** database only.
2. **BYTAN does not guess academic facts.** If the catalog, transcript or prerequisite data is
   missing, the answer is "I don't have that", not an estimate.
3. **BYTAN explains every refusal and every recommendation.** A locked course names the missing
   prerequisite; a recommendation names the reason it ranked where it did.
4. **The assistant is an interface, not an authority.** Eligibility, conflicts and scores come from
   the deterministic engines; the model phrases them.
5. **One student at a time.** No cross-student comparison, ranking or data sharing.

## Data source

We use **real SDU registration data** — the course catalog, sections, timetables and prerequisite
information that is visible to a student during the registration period, plus one real student
transcript (Tileuzhan's own account).

Rules for handling it:

- **Only our own accounts.** Never collect, store or demo another student's transcript, grades,
  GPA or personal data.
- **Anonymize before committing.** Names, student IDs and grades are replaced with synthetic
  values in anything that lands in git or in a hand-in. The catalog (course codes, titles,
  credits, section times) is not personal data and can stay as-is.
- **No credentials in the repo** — no portal passwords, cookies or session tokens, not even in a
  `.env` that is git-ignored by accident.
- **Keep a synthetic fallback.** The demo must run without live portal access: `fixtures/synthetic/`
  is committed and every engine is developed against it. If the registration window closes, the
  project must not stop.
- **Nothing identifying reaches the model.** Prompts, tool arguments, logs and traces carry
  normalized, anonymized data only.
- Ask the lecturer before the sprint 2 hand-in whether using real portal data is acceptable, and
  record the answer here.

## Open questions for the lecturer

- Is using real SDU registration data acceptable, or should the demo run on a synthetic dataset?
- Required tech stack, or free choice? (We have chosen React + TypeScript on the front and
  FastAPI + PostgreSQL on the back — see [architecture.md](architecture.md).)
