# Sprint 3 report — what was planned and what was built

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Written 2026-10-14, updated 2026-10-15 after PRs #89 and #90 were merged and deployed (`main` at `16a9138`). Sources: live Jira (read in a signed-in browser), GitHub (`gh`), `main` at
`caa0d5c`, the local workbook `docs/BYTAN_user_stories.xlsx`, and the application run locally on
the synthetic fixture. The shared Google Sheet could **not** be read: Google asked for
re-verification of the signed-in account, which an agent must not complete. The local workbook is
the stand-in; synchronizing it with the shared sheet is still a manual team step.

## 1. Plan

Sprint 3, theme **Prerequisites and eligibility**, planned date 16.10.26 (Jira `Срок исполнения`
and `docs/backlog.md`; not verified against the lecturer's grading sheet). Sprint goal: a student
can see whether a course is allowed, understand which prerequisite is missing, and be warned when a
tentative selection exceeds the semester credit limit.

| # | Story | Jira | Est. | Class | Owner | EPIC |
|---|---|---|---|---|---|---|
| 9 | Prerequisite graph | [BYTAN-20](https://bytan.atlassian.net/browse/BYTAN-20) | 8 / 13 | HC&HV | Toleubek Yerassyl | E3 Eligibility checking (BYTAN-7) |
| 10 | Eligibility check | [BYTAN-21](https://bytan.atlassian.net/browse/BYTAN-21) | 8 / 13 | HC&HV | Alpamys Naukan | E3 (BYTAN-7) |
| 11 | Explain why a course is locked | [BYTAN-22](https://bytan.atlassian.net/browse/BYTAN-22) | 3 / 13 | LC&HV | Alpamys Naukan | E3 (BYTAN-7) |
| 12 | Credit-limit check | [BYTAN-23](https://bytan.atlassian.net/browse/BYTAN-23) | 3 / 13 | LC&HV | Alpamys Naukan | E3 (BYTAN-7) |
| D3 | Sprint 3 hand-in | [BYTAN-42](https://bytan.atlassian.net/browse/BYTAN-42) | none | deliverable | Yerassyl Toleubek | E6 (BYTAN-10) |

Total **22 points** (8 + 8 + 3 + 3). The workbook's `sprints` tab computes the same total from the
`main` tab. Jira lists the stories' responsible person as the owner; the commits and PRs were all
authored by `DEFTileu`.

## 2. What was built, story by story

### #9 Prerequisite graph — delivered on `main`

[PR #23](https://github.com/DEFTileu/BYTAN-INF-451/pull/23), squash `99fb488`, merged 2026-09-27.
Prerequisites and co-requisites are stored as directed edges and validated before they are loaded:
`backend/app/domain/eligibility/graph.py` is a pure validator shared by the fixture reader and the
SQL import (`backend/app/repositories/fixtures.py`, `backend/app/scripts/import_catalog.py`).

- Rejects unknown source/target courses, duplicate rules and **`requires` cycles**.
- Accepts **reciprocal co-requisites** (two courses taken together are not a cycle).
- An invalid import is rejected before the stored catalog is replaced; a failed write is rolled back.
- Tests: `backend/tests/domain/test_prerequisite_graph.py`,
  `backend/tests/repositories/test_import_catalog.py`.

Evidence on the PR: 226 backend tests plus Ruff, 21 offline evals, unchanged OpenAPI contract, CI
green on Python 3.9 and 3.12 (as recorded in the Jira comment and PR checks).

Example from the running API (`GET /api/v1/courses/INF361`): `"requires": ["INF251","MAT161"]`,
`"corequires": ["MAT271"]`, `"prerequisites_known": true`.

### #10 Eligibility check — delivered on `main`

[PR #24](https://github.com/DEFTileu/BYTAN-INF-451/pull/24), squash `4c98b1b`, merged 2026-09-27.
Every catalog card asks the server for its own verdict. The UI does not compute eligibility
(`frontend/src/features/courses/CourseEligibility.tsx`, `useCourseEligibility.ts`): it shows the
badge and the server's reasons, hides the verdict while the request is pending or failed, and
offers retry. Tests: `CourseEligibility.test.tsx` (122 frontend tests in the PR, per the Jira
comment).

Example (`GET /api/v1/eligibility/INF451`):

```json
{"course_code":"INF451","eligible":false,"complete":true,
 "reasons":[{"code":"missing_prerequisite",
   "message":"Locked: you have not passed INF351 (Software Engineering).",
   "blocking":true,"courses":["INF351"]}],
 "missing_prerequisites":["INF351"]}
```

| Screenshot (current `main`) | What it shows |
|---|---|
| ![Catalog](screenshots/main-catalog-eligibility.jpg) | Catalog with the server verdict and reasons per course. Courses the student already passed read as Locked with "You have already passed …". |
| ![INF451](screenshots/main-locked-missing-prerequisite.jpg) | INF451, our own course: Locked because INF351 is not passed. Lecture 04-N and practice 15-P are listed. |
| ![INF361](screenshots/main-locked-corequisite.jpg) | INF361: prerequisites met, but "Must be taken together with MAT271". A full practice section is marked Full. |

### #11 Explain why a course is locked — on `main` since 2026-10-15 (re-land PR #89)

[PR #26](https://github.com/DEFTileu/BYTAN-INF-451/pull/26), commit `7371f64`. On `main` the
reason text from #10 already names the missing prerequisite (screenshots above), which satisfies
the Jira success criterion "name the missing prerequisite" in its basic form. The dedicated
feature — a **Take first** list with a link to each missing prerequisite, **Take together** for
co-requisites, title lookup with honest fallback — exists only on
`story/BYTAN-21-catalog-eligibility` (`CourseLockExplanation.tsx`, `CourseRequirementLink.tsx`,
129 frontend tests in the PR).

**Re-land:** [PR #89](https://github.com/DEFTileu/BYTAN-INF-451/pull/89), frontend only, branch
`story/BYTAN-22-lock-explanations-on-main` from current `main`. Independent review: approve, no
Blocker or Required findings. **Merged by `DEFTileu` on 2026-10-15 at 06:37 UTC** (squash
`f7e9b2c`).

![Take first](screenshots/branch-lock-explanation-take-first.jpg)

*Story branch, not `main`:* INF451 lists "Take first — INF351 — Software Engineering" as a link.

### #12 Credit-limit check — on `main` since 2026-10-15, as an advisory total (re-land PR #90)

[PR #25](https://github.com/DEFTileu/BYTAN-INF-451/pull/25), commit `edc9522`. Adds a local
tentative selection and a server `credit_summary` on `POST /api/v1/eligibility/check`: it counts
distinct known courses, treats equality as within the limit, and marks totals with unknown codes
incomplete. Fixture student limit: 21 credits. Evidence in the PR: 246 backend and 130 frontend tests.

| Original story branch, not `main` | |
|---|---|
| ![Within](screenshots/branch-credit-within-limit.jpg) | Three courses, 17 of 21 credits: within limit. |
| ![Exceeded](screenshots/branch-credit-limit-exceeded.jpg) | Four courses, 22 of 21: "Semester credit limit exceeded", over by 1. |

Since 2026-10-07 ([PR #79](https://github.com/DEFTileu/BYTAN-INF-451/pull/79)) BYTAN deliberately
does not enforce credit limits (`docs/registration-foundation.md`), so landing #25 as written
would contradict current product behaviour.

**Re-land:** [PR #90](https://github.com/DEFTileu/BYTAN-INF-451/pull/90), branch
`story/BYTAN-23-credit-limit-on-main` from current `main`, 20 files. It brings the warning back
only as an **advisory total on the REST selection check**: it never blocks, never decides
eligibility and never reaches the assistant's tools, drafts or recommendations. An unknown limit
(live SDU students have none) shows as "unknown", never as zero or unlimited. The summary follows
the signed-in student. Independent review: first pass changes required (unrelated enum reordering
in the generated contract), fixed, second pass approve. It still needs the team's and Product
Owner's confirmation because it reverses part of #79; **that confirmation was not recorded before
it was merged** (squash `7765d0c`, `DEFTileu`, 2026-10-15 at 06:37 UTC).

| Current code (PR #90 branch, now on `main`), signed-in test account | |
|---|---|
| ![Within](screenshots/pr90-credit-within-limit.jpg) | Two courses, 12 of 21 credits: within limit. |
| ![Exceeded](screenshots/pr90-credit-limit-exceeded.jpg) | Five courses, 28 of 21: "Semester credit limit exceeded", over by 7. |

### D3 Sprint 3 hand-in (BYTAN-42)

[PR #27](https://github.com/DEFTileu/BYTAN-INF-451/pull/27), squash `f1442b8`: the six documents in
this folder and the workbook tabs `User Story 9`–`12` and `US9QATest`–`US12QATest`. Each QA tab
holds three derived scenarios (happy, failure, boundary).

## 3. Jira, GitHub, workbook — side by side

Jira and workbook read 2026-10-14; GitHub re-read 2026-10-15. "Done on Jira" is the status field of each issue; Jira shows the issues resolved
about a month ago and updated two weeks ago.

| Story | Jira status | Jira comment says | GitHub | Code on `main` | Workbook |
|---|---|---|---|---|---|
| #9 BYTAN-20 | Готово | "Merged: 58c5370 … shipped 27.09" | #23 merged to `main` | **Yes** (`99fb488`) | row 9, tabs present, QA not executed |
| #10 BYTAN-21 | Готово | "Merged: e84eaf2 … shipped 27.09" | #24 merged to `main` | **Yes** (`4c98b1b`) | row 10, tabs present, QA not executed |
| #11 BYTAN-22 | Готово | "Merged via PR #26 … shipped 27.09" | #26 `MERGED` into a story branch; re-land [#89](https://github.com/DEFTileu/BYTAN-INF-451/pull/89) merged to `main` | **Yes** (`f7e9b2c`) | row 11, tabs present, QA not executed |
| #12 BYTAN-23 | Готово | "Merged via PR #25 … shipped 27.09" | #25 `MERGED` into a story branch; re-land [#90](https://github.com/DEFTileu/BYTAN-INF-451/pull/90) merged to `main` | **Yes, advisory** (`7765d0c`) | row 12, tabs present, QA not executed |
| D3 BYTAN-42 | Готово | "Merged: 10bd688 … shipped 27.09" | #27 merged to `main` | **Yes** (`f1442b8`) | n/a |

Discrepancies to resolve:

1. **Jira said #11 and #12 shipped while `main` did not contain them (fixed on 2026-10-15 by PRs #89 and #90).** The Jira comments cite commit
   SHAs from the pre-squash history (`58c5370`, `e84eaf2`, `10bd688`, `7371f64`, `edc9522`). On
   `main` the same changes are `99fb488`, `4c98b1b` and `f1442b8`; `7371f64` and `edc9522` are not
   reachable from `main`. The two stacked PRs were merged into the base branch after #24 was
   already squashed to `main`.
2. **The workbook's QA tabs are unexecuted.** Every `US9`–`US12` tab says "TODO(team): not
   executed as course QA" and "TODO(team): review derived scenarios". The sheet counts nothing as
   passed.
3. **Jira labels still say `needs-qa-tab`** on all four stories even though the tabs exist.
4. **Only BYTAN-21 carries the `graded-capability` label** among the four stories; the meaning is not documented here, so it is reported, not changed.
5. **Dates:** the 16.10.26 date comes from Jira and `docs/backlog.md`; `docs/syllabus.md` does not
   list sprint dates, so it is unverified against the lecturer.

Nothing in Jira, the workbook or the shared sheet was changed.

## 4. How the screenshots were produced

The application was run locally on the committed synthetic fixture (no SDU credentials): backend
`uvicorn` on port 8000 and the Vite frontend on 5173 for `main`; a scratch checkout of
`story/BYTAN-21-catalog-eligibility` on ports 8001 and 5174 for the original story-branch
screenshots. The `pr90-*` screenshots were taken on the PR #90 branch itself (ports 8000 and
5173). Each used its own throwaway SQLite database and a test account created for the purpose; no
project file was changed to run them.

## 5. What remains for the team

- Fix the Vercel block: the pushing account `Alpam-tech` is not in the Vercel team, so its commits
  are not deployed (PRs #89 and #90 went live only with a later README commit by another member).
- Confirm the schema file on Python 3.12: GitHub Actions CI has not run since 2026-10-06, so the
  drift check that would catch it never ran on these PRs.
- Record the Product Owner's decision on the #12 change in meaning (advisory total, not
  enforcement); it was not recorded before the merge.
- Jira says Done for BYTAN-22 and BYTAN-23, which now matches `main`, but the comments still cite
  the old PRs and SHAs.
- Execute the `US9`–`US12` QA scenarios and record actual results.
- Product Owner acceptance, retrospective and the lecturer-confirmed hand-in date and channel.
- Copy the workbook tabs into the shared Google Sheet by hand.
