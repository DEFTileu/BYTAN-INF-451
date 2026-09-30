# Fixtures

## `synthetic/` — committed, and the default everything runs on

A small, completely invented semester: 11 courses, 18 sections, a prerequisite graph and one
student. No real person, no real transcript, no real grade. Safe to commit, safe to show in a
demo, safe to put in a hand-in.

It exists so that:

- the demo works with **no live SDU access** — which matters, because the registration window
  closes long before the final defence;
- the domain tests are fast and reproducible;
- a new team member can run the whole project five minutes after cloning, with no credentials.

`BYTAN_DATA_SOURCE=fixture` (the default in `.env.example`) reads from here.

| File | Contents |
|---|---|
| `courses.json` | code, title, credits, mandatory/elective, department |
| `sections.json` | lecture (`N`), practice (`P`) and, where a course offers one, lab (`L`) sections with time slots, instructor, capacity, enrolment |
| `prerequisites.json` | `requires` (must be passed first) and `corequires` (may be taken together) |
| `students.json` | one anonymized student: program, year, credit limit, completed courses, study plan, interests |

### What the data is shaped to exercise

Deliberate, not accidental — change these and tests will tell you:

- `INF271` is **failed** by the student, so retake and "needs to be scheduled first" have a case.
- `INF351-01P` and `INF361-01P` are **exactly full** (`capacity == enrolled`), so the solver's
  capacity constraint is exercised.
- `INF451` requires `INF351`, which the student has not passed — a locked course with a named
  missing prerequisite.
- `INF361` has a **co-requisite** (`MAT271`), so co-requisite handling has a case.
- The study plan (`INF271`, `INF351`, `MAT271`, `INF372`) totals **exactly 21 credits**, the
  student's limit — the boundary, where off-by-one errors live.
- Several courses have two lecture and two practice sections, so timetable search has something to
  search.
- `INF372` also has a lab (`INF372-01L`), so the solver's lecture+practice+lab case and a hard
  day-off that must clear all three kinds both have something real to exercise.

### Changing it

Keep it internally consistent: every `course_code` in `sections.json` and `prerequisites.json`
must exist in `courses.json`, and `enrolled` must not exceed `capacity`.
`backend/tests/domain/test_fixtures.py` checks this — run `make test` after editing.

## `local/` — never committed

Git-ignored (`.gitignore`). This is where a real export from the SDU portal lands while you work
on the adapter.

**Before anything from `local/` becomes a fixture, a test file, a screenshot or a hand-in:**

- only your **own** account's data — never another student's;
- replace names, student IDs and grades with synthetic values;
- keep the catalog (codes, titles, credits, section times) — that is not personal data;
- no credentials, cookies or session tokens, in any file, ever.

**Sections export.** Save each raw SearchCourse response as `local/sections-raw<anything>.json`
and run `python -m app.scripts.export_sdu_sections` from `backend/`. It writes
`local/sections.json` with every `instructor` replaced by `Instructor NN` (numbered by first
appearance). When promoting it to `synthetic/`, every section's `course_code` must exist in
`courses.json` — reconcile the two files first.

The rules in full: `docs/project-brief.md` and `CLAUDE.md` §11. The reviewer checks `/fixtures/`
for privacy on every PR (`.github/CODEOWNERS`).
