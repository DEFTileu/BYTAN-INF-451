# Implementation and QA evidence

Evidence prepared on 2026-10-01. A merged pull request, a local automated check, independent agent
review, CI, human code review and Product Owner acceptance are separate events. This file
distinguishes them.

## Delivered work

| Story | Concrete evidence available during preparation | Remaining work |
| --- | --- | --- |
| #4 / BYTAN-15 | [PR #19](https://github.com/DEFTileu/BYTAN-INF-451/pull/19) "Show lecture and practice sections in the course catalog", merged 2026-09-27 as `b5f3e0caf7b8`. Present on `main`: the catalog screen, `CourseCard`, `SectionList` and `SectionRow`. | Team runs `US4QATest` and records course QA. |
| #5 / BYTAN-16 | Two merged PRs. [PR #14](https://github.com/DEFTileu/BYTAN-INF-451/pull/14) "SDU data adapter — transcript/study-plan half", merged 2026-09-24 as `072c2ef0c6f1`. [PR #41](https://github.com/DEFTileu/BYTAN-INF-451/pull/41) "Parse SDU sections and time slots into the fixture", merged 2026-09-30 as `0ade600a2667`. Present on `main`: `backend/app/scripts/export_sdu_transcript.py`, `export_sdu_sections.py` and the committed `fixtures/synthetic/` dataset. | Team runs `US5QATest`. Scenario 1 needs an open registration window; Scenario 2 is demonstrable offline today. |
| #6 / BYTAN-17 | [PR #15](https://github.com/DEFTileu/BYTAN-INF-451/pull/15) "Add course catalog fixture import script", merged 2026-09-25 as `f22617c5a37b`. Present on `main`: `backend/app/scripts/import_catalog.py` and the `make import-catalog` target. | Team runs `US6QATest`, including the invalid-section rejection path. |
| #7 / BYTAN-18 | [PR #17](https://github.com/DEFTileu/BYTAN-INF-451/pull/17) "Add the student profile and transcript", merged 2026-09-25 as `2fe525580da6`. Present on `main`: the profile screen and `backend/app/scripts/import_transcript.py`. | Team runs `US7QATest`, including the unknown-course-code path. |
| #8 / BYTAN-19 | Split across two PRs. Backend merged: [PR #45](https://github.com/DEFTileu/BYTAN-INF-451/pull/45) "Filter the catalog by credits and weekday", merged 2026-09-30 as `201ca12582c1`. Frontend **open and unmerged**: [PR #54](https://github.com/DEFTileu/BYTAN-INF-451/pull/54) "Filter the catalog by program, credits and weekday", opened 2026-10-01, ready for review, reviewer `@DEFTileu`. | **Human review and merge.** Then `/done` for BYTAN-19, then course QA. |

For the four merged stories this package records the merged commit, not a re-run of each PR's
checks. Those PRs passed the CI required to merge at their time; this artifact does not claim their
suites were re-executed inside the deliverable branch.

## Story #8 — verification performed for this package

Story #8 is the one still in flight, so its evidence was produced first-hand on 2026-10-01 rather
than quoted. The checks below ran on **PR #54's branch** `story/BYTAN-19-catalog-filter-controls`,
base `origin/main` @ `1d5d0e8` — not on this deliverable branch, which contains no frontend change.

- **Automated checks, all passing on the branch:** `npm run lint`, `npm run format:check`,
  `npm run typecheck`, `npm test` (31 files, 340 tests) and `npm run build`. Backend checks were
  not run because no backend file changed; there are no integration tests or AI evals in this
  story's scope.
- **Independent review:** `bytan-code-reviewer`, independent of the agent that wrote the code, over
  three rounds. Round 1 raised no Blocker and four Required findings; round 2 confirmed four fixes
  and raised one further Required; round 3 approved with no Blocker and no Required outstanding.
  Findings covered a screen-reader announcement that read filter values without their names, a
  "0 courses" announcement on a failed load, a link-validation gate that rejected valid shared
  links, and keyboard focus dropping to the document body when a filter chip removed itself.
- **Manual run against a local backend and the synthetic fixture**, recorded in the session:
  `?credits=6` → "5 of 11 courses"; `?credits=6&weekday=monday` → "2 of 11", INF351 and INF361,
  matching a direct API call; `?department=Mathematics&credits=6&weekday=monday` → no results with
  the active filters named in prose and the filter bar still on screen; removing one filter chip
  dropped exactly that URL parameter and left the others applied;
  `?credits=abc&weekday=funday&search=data` dropped both invalid parameters, kept the search term
  and showed a warning naming them; the mobile layout at 375×812 collapsed the bar behind a
  "Filters (2)" control while keeping the active-filter chips visible.

This is agent-run verification. It is not course QA, not human review and not Product Owner
acceptance.

## Defect found in the graded QA material

`US8QATest` Scenario 1 reads: *Given the catalog is displayed, When the student filters by 3
credits, Then only 3-credit courses remain in the list.*

`fixtures/synthetic/courses.json` contains only 5-credit and 6-credit courses. The scenario cannot
pass against the demo dataset, and the credits filter will never offer a "3" option, because its
options are derived from the catalog rather than hard-coded. A hard-coded "3" was deliberately not
added: an option that matches nothing is exactly the failure Scenario 2 exists to catch.

**TODO(team):** the story owner either amends the scenario to a credit value the catalog holds, or
adds a 3-credit course to the fixture. Until then Scenario 1 cannot be signed off as written. This
is a defect in the acceptance material, not in the implementation.

## Known limitations carried out of this sprint

These are recorded so the review is not surprised by them. None is a blocker for the sprint goal.

- **No catalog facets endpoint.** The filter option lists and the "X of N" denominator read the
  first page of the catalog (`limit: 100`). Beyond 100 courses the option lists truncate. Recorded
  as a TODO in the source; it needs its own Jira issue, which an agent should not open unilaterally.
- **Single-select filters only**, matching the merged server contract. Filtering by two programs at
  once would require a contract change first.
- **Weekday means "the course has a session that day"**, which is the merged server behaviour. The
  control states this; confirm the wording matches what the story owner intended.
- Several fixture courses carry no sections and are shown with a warning. This is story #4's
  Scenario 2 behaviour, not a data error.

## Workbook checks

- `docs/BYTAN_user_stories.xlsx` already carries `User Story 4` / `US4QATest` through
  `User Story 8` / `US8QATest`, each with the lecturer's template and two Given/When/Then
  scenarios. No tab was added or altered for this package.
- Verified by reading the workbook: every sprint-2 QA tab holds criteria only. **No tester, date or
  actual result is recorded anywhere.** Execution fields remain TODO(team) rather than an assumed
  Pass.
- The workbook is a local preparation artifact. Google Sheet synchronization remains manual.

## Acceptance record

| Event | Result |
| --- | --- |
| Manual end-to-end sprint demo | TODO(team): run the procedure in demo.md and record observations |
| Course QA execution | TODO(team): tester, date, fixture/commit and actual result for each of the ten scenarios |
| Human PR review and merge | Stories #4–#7 merged. **Story #8: TODO(team)** — PR #54 open |
| Product Owner acceptance | TODO(team): accepted/rejected stories and reasons |
| Lecturer question on real SDU data | TODO(team): unanswered; still open at `docs/project-brief.md:118` |
| Hand-in | TODO(team): lecturer-confirmed date/channel and submission reference |
