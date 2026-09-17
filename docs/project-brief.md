# Project brief — CourseMate

Topic #2 for INF 451, team BYTAN. Scope is written in the week 01 top-down form
(`docs/lectures/week-01-practice-01.md`): **Goal → EPIC → User Story → Feature**.

## Project title

- **Product name:** CourseMate
- **Official title (keep on every cover page and hand-in):** Intelligent Course Registration
  Assistant — INF 451 course project, topic #2, team BYTAN

## Project goal

Written in the form the lecturer used on slide 12 of Practice 1 — context, then one imperative
sentence:

> As an extension to the existing SDU student registration portal — **create an intelligent
> course registration assistant that recommends eligible courses and assembles a conflict-free
> timetable from the student's own study plan, transcript and personal preferences.**

Expanded, for the report and the defence:

CourseMate helps an SDU bachelor student get through the registration period without manual
trial and error. It reads the student's study plan, completed courses and the semester's course
catalog, decides which courses the student is actually eligible for and explains every refusal,
then searches all lecture (`N`) and practice (`P`) section combinations to produce complete
timetables that contain no time overlap and respect the student's preferences. A chatbot is the
entry point to all of it. The student makes the final decision and registers in the SDU portal
themselves — CourseMate never submits anything on their behalf.

### Success criteria (how we will prove the goal was met)

| Criterion | Target for the final demo |
|---|---|
| Eligibility | For the test student, every course is correctly marked eligible or locked, with the missing prerequisite named |
| Timetable | At least one complete conflict-free timetable is produced, or the blocking pair of sections is named when none exists |
| Explainability | 100 % of recommendations are shown with the reason they were recommended |
| Offline demo | The whole flow runs from the committed fixture, with no live portal access |
| Safety | Zero registrations submitted to the live SDU portal |

## EPICs (draft — confirm with the team and the lecturer)

| EPIC | Description | Owner |
|---|---|---|
| E1. Course recommendation | Suggest courses that fit the student's program, completed courses, credit budget and interests | Bakdaulet Omirzak |
| E2. Schedule conflict detection | Detect timetable overlaps between selected sections and propose alternatives | Alpamys Naukan |
| E3. Eligibility checking | Verify prerequisites, co-requisites, credit limits and program rules before registration | Alpamys Naukan |
| E4. Registration chatbot | Conversational interface over E1–E3 that answers registration questions | Tileuzhan Sairanbek |
| E5. Data & catalog | Course catalog, sections, timetable and student transcript data model | team |
| E6. Project management artifacts | Backlog, sprint deliverables, Trello board, final presentation | Nurdaulet Berdikul (PO), Toleubek Yerassyl (SM) |

## User stories

Stories live on the Trello board (https://trello.com/b/6Ga8sBtp/bytan) and are mirrored per
sprint in `weeks/sprint-XX/`. Every story carries all 14 columns of the lecturer's template:
`#story`, `story_title`, `story description`, `story_estimation / range`, HC&HV / LC&HV / HC&LV /
LC&LV, `User_role`, `Pre-Requirements`, `QA Test`, `Responsible person`, `Iteration`, `Deadline`.

User roles in this project: **Student**, **Academic advisor**, **Administrator**.

TODO(team): write sprint 1 stories for E5 and E3 (the two engines everything else depends on).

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
- **Keep a synthetic fallback.** The demo must run without live portal access: export the data
  once into a fixture file and develop against that. If the registration window closes, the
  project must not stop.
- Ask the lecturer before the sprint 2 hand-in whether using real portal data is acceptable, and
  record the answer here.

## Open questions for the lecturer

- Is using real SDU registration data acceptable, or should the demo run on a synthetic dataset?
- Required tech stack, or free choice?
