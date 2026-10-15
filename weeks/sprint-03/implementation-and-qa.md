# Implementation and QA evidence

Evidence prepared on 2026-09-27 and refreshed on 2026-10-15 against `main` at `16a9138`. The
PR and test claims in the table are **historical** (as reported on 2026-09-27); the new
"State on `main`" column is what was checked on 2026-10-14. A local automated check, independent agent review, CI,
human code review and Product Owner acceptance are separate events.

| Story | Concrete evidence available during preparation | State on `main` (2026-10-14) | Remaining work |
| --- | --- | --- | --- |
| #9 / BYTAN-20 | [PR #23](https://github.com/DEFTileu/BYTAN-INF-451/pull/23) merged, as verified by the coordinating agent. Jira review comment records 226 backend tests plus Ruff, 21 offline evals, unchanged contract, SQLite migrations, focused 24 tests and FK-enabled rollback check. | Merged 2026-09-27 as `99fb488`; CI green (backend 3.9 and 3.12, frontend, api-contract, Docker builds). | Team runs US9QATest and records course QA. Reconcile stale Jira status through `/done`. |
| #10 / BYTAN-21 | [PR #24](https://github.com/DEFTileu/BYTAN-INF-451/pull/24) ready for review. Coordinating agent reports local frontend lint/typecheck/tests/build passing with 122 tests, independent reviewer approval and green CI including Docker builds. Catalog renders individual server verdicts and unavailable/retry states. | Merged 2026-09-27 as `4c98b1b`; CI green. Verdict, reason list and retry state are in `CourseEligibility.tsx`. | Human review/merge and course QA TODO(team). |
| #11 / BYTAN-22 | [PR #26](https://github.com/DEFTileu/BYTAN-INF-451/pull/26) ready for review, stacked on #24. Coordinating agent reports 129 frontend tests and lint/typecheck/build checks passing, independently repeated by the reviewer with approval and no blockers. All applicable CI passed, including frontend/API gates and Docker builds. Backend tests were skipped by the unchanged-backend gate. | **Was not on `main` after #26** (PR base was `story/BYTAN-21-catalog-eligibility`; `7371f64` is not an ancestor of `main`). Re-landed and merged as [PR #89](https://github.com/DEFTileu/BYTAN-INF-451/pull/89) (`f7e9b2c`). | Human review/merge and course QA TODO(team). |
| #12 / BYTAN-23 | [PR #25](https://github.com/DEFTileu/BYTAN-INF-451/pull/25) ready for review, stacked on #24. Coordinating agent reports 246 backend tests and 130 frontend tests passing, with lint/format/typecheck/build checks, stable API regeneration and independent reviewer approval. All CI passed, including Python 3.9/3.12, frontend and Docker builds. | **Was not on `main` after #25**, same cause (`edc9522`). Separately, [#79](https://github.com/DEFTileu/BYTAN-INF-451/pull/79) (2026-10-07) states BYTAN does not enforce credit limits, so this behaviour is no longer product intent. Re-landed in narrower, advisory form and merged as [PR #90](https://github.com/DEFTileu/BYTAN-INF-451/pull/90) (`7765d0c`). | Human review/merge and course QA TODO(team). |

These counts come from the coordinating agent's current-session verification or the linked
Jira review comment. This artifact does not claim those suites were rerun inside the deliverable
branch. Refresh the evidence with final commit/PR URLs and checks before the review.

## Stacked-PR finding (2026-10-14)

PRs #25 and #26 were stacked on #24's branch. #24 was squash-merged into `main` at 09:02:38 UTC
on 2026-09-27; #25 and #26 were then merged into `story/BYTAN-21-catalog-eligibility` at
09:02:45 and 09:03:15 UTC, a branch that was no longer going to `main`. Checks run on
2026-10-14:

- `git merge-base --is-ancestor edc9522 main` and the same for `7371f64`: both false.
- `git diff 4c98b1b origin/story/BYTAN-21-catalog-eligibility` still shows 24 changed files,
  including `CourseLockExplanation.tsx`, `SelectionPanel.tsx`, `SelectionCreditStatus.tsx` and the
  `credit_summary` field of `POST /api/v1/eligibility/check`.
- `main` contains `backend/app/services/selection_catalog.py` but no credit summary, lock explanation or
  selection panel.

The earlier evidence for #11 and #12 stays valid for those branches. It is not evidence about
`main`. Landing them needs a new PR against `main` (and a conflict check against #79, which
changed `eligibility.py` and `schemas/eligibility.py`) — a team decision, not done here.

## Re-land PRs (2026-10-14/15)

Both PRs branch from `main` at `caa0d5c`, carry the Jira key in branch, commit and title, and went
through an independent `bytan-code-reviewer` pass before creation. Both were opened as drafts and
**merged by `DEFTileu` on 2026-10-15 at 06:37 UTC** (#89 as `f7e9b2c`, #90 as `7765d0c`), with no GitHub
review recorded. Numbers are from the PR descriptions and this session's local runs: **GitHub
Actions CI (backend, frontend, API contract) did not run on these PRs** — its last runs are from
2026-10-06 — so the only external checks were Vercel's.

| | [PR #89](https://github.com/DEFTileu/BYTAN-INF-451/pull/89) — BYTAN-22 | [PR #90](https://github.com/DEFTileu/BYTAN-INF-451/pull/90) — BYTAN-23 |
| --- | --- | --- |
| Scope | Frontend only, 6 files: Take first / Take together links and title lookup | Backend, contract and frontend, 20 files: advisory `credit_summary`, catalog selection panel |
| Adapted to `main` | Kept the `complete` badge prop added after #26; added `MemoryRouter` to the catalog test | Unknown limit reported as unknown; account-aware; model tools stay credit-free via a separate `SelectionEligibilityResponse`; page re-wired onto the filter page |
| Checks run | vitest 51 files / 492 tests, eslint, prettier, tsc, build clean | pytest 1055 of 1056 (the failure is a local Python 3.9 enum-order artefact; CI uses 3.12), 125 AI evals, ruff clean, vitest 51 files / 494 tests, eslint, prettier, tsc clean |
| Manual check | Not run on this branch (run earlier on the original story branch) | Run locally with a signed-in test account: 12 of 21 within limit, 28 of 21 exceeded by 7 |
| Independent review | Approve; no Blocker or Required; six Suggestions left open | First pass: changes required (R1, unrelated enum reordering in the generated contract). Fixed. Re-review: approve |
| External checks | Vercel preview pass at open; production deploy of `f7e9b2c` blocked | Vercel "Deployment was blocked" (Vercel bot: `Alpam-tech` is not in the Vercel team); production deploy of `7765d0c` blocked; Railway success. The Python 3.12 schema-drift check never ran |
| Needs a human | Course QA | Product Owner confirmation of the change in meaning of #12 (not recorded before the merge); course QA; a Python 3.12 check of the schema file |

Screenshots of the #12 behaviour on current code are in `screenshots/pr90-*.jpg`.

### Deployment of the re-lands

Both merge commits were deployed by Railway (backend, `api-bytan.javazhan.tech`) but **blocked** by
Vercel (frontend). Vercel's bot comment on #90: the pushing account `Alpam-tech` is attempting to
deploy to the `tileuzhanjuz40-1081's projects` team "but is not a member of this team". The
frontend was redeployed by the next commit on `main`, `16a9138` (README only, another team
member, 06:50 UTC), which contains both PRs; Vercel and Railway reported success. The live bundle
was not inspected (the deployment URL redirects to a Vercel login). Until `Alpam-tech` is added to
the Vercel team or deploys go through the owner's account, its next commit will be blocked again.

## Combined implementation check

The coordinating agent checked stories #10–12 together in an isolated temporary checkout:
BYTAN-23 base `da67cfdc4179c72726ef9e90cc15c31e8ea2b30e`, with BYTAN-22's diff from
`4fdc4c0ac96bd75d9d10f0ad2be9eecf32e6af7c` to
`1c4560c1dbdc9707aad4506f420109b5ab8837f6` applied cleanly.
Patch applicability, diff check, lint, format, typecheck and build passed. **137 frontend tests
in 17 files passed.** This verified, at that time, that the catalog verdict, explanation and credit-selection
changes coexisted on a temporary stack. It says nothing about `main`. The temporary checkout was removed after verification.

There was no additional backend or generated-client change in the combined diff. Backend tests
were not rerun for this integration check; #12's separate backend evidence remains 246 tests.
This automated integration check does not replace manual course QA or human acceptance.

## Workbook checks

- Added the eight requested detail/QA tabs while preserving the lecturer's existing section
  structure, stakeholders box and Given/When/Then examples.
- Preserved existing 49 formulas, existing estimates, ownership, sprint classifications and all
  unrelated cells and styles. Only story 9–12 main-sheet navigation and QA links changed.
- Formula recalculation returned Sprint 3's total of 22. Formula-error scan found no errors.
- Derived QA scenarios are clearly labeled. Actual execution results and approval fields remain
  TODO(team), rather than an assumed Pass.
- The workbook is a local preparation artifact. Google Sheet synchronization remains manual.

## Acceptance record

| Event | Result |
| --- | --- |
| Manual end-to-end sprint demo | TODO(team): run the procedure in demo.md and record observations |
| Derived scenario approval | TODO(team): PO/development team reviews each new QA case |
| Course QA execution | TODO(team): tester, date, fixture/commit and actual result for each scenario |
| Human PR review and merge | #23, #24, #89 and #90 merged to `main` by `DEFTileu`; GitHub records no review on any of them. #25 and #26 were merged only into a stacked branch (see above). TODO(team): record who reviewed |
| Product Owner acceptance | TODO(team): accepted/rejected stories and reasons |
| Hand-in | TODO(team): lecturer-confirmed date/channel and submission reference |
