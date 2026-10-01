# Offline Sprint 2 demo procedure

This is a prepared script. No demo attendance or outcome is asserted.

Steps 1–5 run against `main` alone. **Step 6 (story #8's filters) needs
[PR #54](https://github.com/DEFTileu/BYTAN-INF-451/pull/54), which is not merged** — check out its
branch, or move step 6 to the review after the merge. A clean checkout of this deliverable branch
does not contain it.

Record the checked commit, fixture revision, tester and date before running the script.

## Setup

Follow the repository README: Python ≥3.9 and Node ≥20, `make setup`, then `make backend` and
`make frontend` in two terminals. The committed `fixtures/synthetic/` dataset keeps this procedure
independent of SDU credentials and live portal access.

Three setup facts were confirmed by running this on 2026-10-01. They cost time if discovered during
the demo:

- **Re-run `make setup` if the checkout is older than the current `main`.** A stale
  `backend/.venv` fails at import with `ModuleNotFoundError: No module named 'bs4'`, because a
  later sprint added `beautifulsoup4` to `backend/pyproject.toml`. The failure looks like a broken
  backend, not a stale environment.
- **The catalog screen is behind authentication and there is no self-registration on `main`** — it
  was removed when SDU sign-in became the login page. Have a working sign-in prepared before the
  demo rather than discovering this in front of the audience.
- **Run `make migrate` and `make import-catalog` before demonstrating sections.** Against an empty
  database the catalog renders courses but every course reports "No sections available", which
  looks like a story #4 defect and is not one. A correct import prints
  `imported 11 courses, 19 sections (20 time slots), 11 prerequisite edges`.

`.env` may point `DATABASE_URL` at SQLite, in which case Docker and `make db` are not needed.

## Demonstration

1. **Story #5 — the adapter and the offline guarantee.** Show `fixtures/synthetic/` and the two
   export scripts, `backend/app/scripts/export_sdu_transcript.py` and `export_sdu_sections.py`.
   Show that the committed fixture carries no credentials and no other student's data. This is
   `US5QATest` Scenario 2: the registration window is closed, the application starts, it loads the
   committed fixture and every feature keeps working. Scenario 1 needs an open window and cannot be
   demonstrated on demand — say so rather than implying it was run.
2. **Story #6 — one stored source.** Run `make import-catalog` and read the printed counts against
   `fixtures/synthetic/courses.json` and `sections.json`. This is `US6QATest` Scenario 1. For
   Scenario 2, show the import's validation of a section with no time slot through its tests rather
   than by hand-editing the fixture during the demo.
3. **Story #4 — the catalog.** Open `/courses`. Every course shows code, title and credits, and its
   N and P sections with weekday, time, room and free seats. This is `US4QATest` Scenario 1. For
   Scenario 2, point at a fixture course that genuinely has no sections — several do — and show the
   warning rather than an empty gap.
4. **Story #7 — profile and transcript.** Open the profile screen. Show program, year, earned
   credits and the completed courses from the anonymized fixture. This is `US7QATest` Scenario 1.
   Scenario 2, an unknown course code in the transcript, is shown through the import's reporting
   behaviour.
5. **Cross-story point worth making.** The catalog's eligibility labels come from the server, not
   from a rule in the interface. That is what stories #5–#7 bought: one source that later sprints
   reason over.
6. **Story #8 — filters.** Requires PR #54. Verified outcomes against the synthetic fixture on
   2026-10-01:
   - Filter Credits = 6 → "5 of 11 courses", only 6-credit courses remain. This is `US8QATest`
     Scenario 1 **with the credit value corrected from 3 to 6** — see the defect recorded in
     `implementation-and-qa.md`. Do not present it as the scenario exactly as written.
   - Add Weekday = Monday → "2 of 11", INF351 and INF361, both with a Monday session. The filters
     intersect; the second did not replace the first.
   - Set Program = Mathematics with the other two still on → no results, with the message "No
     course matches these filters", the active filters named in prose, the filter bar still on
     screen and a "Clear all filters" action. This is `US8QATest` Scenario 2.
   - Remove the Program chip → exactly that filter is dropped and the other two remain applied.
   - Open `/courses?credits=abc&weekday=funday&search=data` → both invalid values are ignored with
     a warning naming them, and the valid search term still applies. Shows that a stale or
     hand-edited link degrades instead of breaking.
   - Narrow the window to phone width → the filter bar collapses behind "Filters (2)" while the
     active-filter chips stay visible.

## Record after the demo

TODO(team): tester/date/commit, scenarios executed, actual observations, failures, accessibility
checks, audience, Product Owner decision and follow-up issue references. Copy actual results into
the corresponding `US4QATest`–`US8QATest` execution fields. Preserve any failure and its recovery
steps. If step 6 was deferred because PR #54 was still unmerged, record that instead of recording a
pass.
