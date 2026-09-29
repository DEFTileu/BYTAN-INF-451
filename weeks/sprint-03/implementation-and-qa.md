# Implementation and QA evidence

Evidence prepared on 2026-09-27. A local automated check, independent agent review, CI,
human code review and Product Owner acceptance are separate events.

| Story | Concrete evidence available during preparation | Remaining work |
| --- | --- | --- |
| #9 / BYTAN-20 | [PR #23](https://github.com/DEFTileu/BYTAN-INF-451/pull/23) merged, as verified by the coordinating agent. Jira review comment records 226 backend tests plus Ruff, 21 offline evals, unchanged contract, SQLite migrations, focused 24 tests and FK-enabled rollback check. | Team runs US9QATest and records course QA. Reconcile stale Jira status through `/done`. |
| #10 / BYTAN-21 | [PR #24](https://github.com/DEFTileu/BYTAN-INF-451/pull/24) ready for review. Coordinating agent reports local frontend lint/typecheck/tests/build passing with 122 tests, independent reviewer approval and green CI including Docker builds. Catalog renders individual server verdicts and unavailable/retry states. | Human review/merge and course QA TODO(team). |
| #11 / BYTAN-22 | [PR #26](https://github.com/DEFTileu/BYTAN-INF-451/pull/26) ready for review, stacked on #24. Coordinating agent reports 129 frontend tests and lint/typecheck/build checks passing, independently repeated by the reviewer with approval and no blockers. All applicable CI passed, including frontend/API gates and Docker builds. Backend tests were skipped by the unchanged-backend gate. | Human review/merge and course QA TODO(team). |
| #12 / BYTAN-23 | [PR #25](https://github.com/DEFTileu/BYTAN-INF-451/pull/25) ready for review, stacked on #24. Coordinating agent reports 246 backend tests and 130 frontend tests passing, with lint/format/typecheck/build checks, stable API regeneration and independent reviewer approval. All CI passed, including Python 3.9/3.12, frontend and Docker builds. | Human review/merge and course QA TODO(team). |

These counts come from the coordinating agent's current-session verification or the linked
Jira review comment. This artifact does not claim those suites were rerun inside the deliverable
branch. Refresh the evidence with final commit/PR URLs and checks before the review.

## Combined implementation check

The coordinating agent checked stories #10–12 together in an isolated temporary checkout:
BYTAN-23 base `da67cfdc4179c72726ef9e90cc15c31e8ea2b30e`, with BYTAN-22's diff from
`4fdc4c0ac96bd75d9d10f0ad2be9eecf32e6af7c` to
`1c4560c1dbdc9707aad4506f420109b5ab8837f6` applied cleanly.
Patch applicability, diff check, lint, format, typecheck and build passed. **137 frontend tests
in 17 files passed.** This verifies that the catalog verdict, explanation and credit-selection
changes coexist. The temporary checkout was removed after verification.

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
| Human PR review and merge | TODO(team): record reviewers and merged commit for remaining stories |
| Product Owner acceptance | TODO(team): accepted/rejected stories and reasons |
| Hand-in | TODO(team): lecturer-confirmed date/channel and submission reference |
