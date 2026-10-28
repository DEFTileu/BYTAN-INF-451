# Implementation and QA evidence

Evidence prepared on 2026-10-28 against `main` at `789ab85` and PR #103 at `5c4203e`, which merged
unchanged as `1def4f3` the same day. A local
automated check, independent agent review, CI, human code review and Product Owner acceptance are
separate events; this file keeps them apart.

| Story | Evidence recorded in the PR | Checked on 2026-10-28 | Remaining work |
| --- | --- | --- | --- |
| #13 / BYTAN-24 | [PR #42](https://github.com/DEFTileu/BYTAN-INF-451/pull/42): gap analysis against the story; two fixes (repeated section, same-course blocking pair). Reported `375 passed`, ruff clean, 3 new domain tests and 1 API test. Independent review: approve with one Required (commit trailer), resolved. | `0733f8d` is an ancestor of `main`. Domain tests (`tests/domain`) plus `tests/api/test_timetable.py` and `tests/api/test_account.py`: **244 passed** on `main` `789ab85`. | Execute US13QATest. Reconcile Jira through `/done BYTAN-24`. |
| #14 / BYTAN-25 | [PR #44](https://github.com/DEFTileu/BYTAN-INF-451/pull/44): `build_candidate_pool`, 23 pool tests, `394 passed`. First review found a Blocker (co-requisite chains resolved one step deep) and a Required (missing chain tests); both fixed with a fixpoint and 5 tests. Re-review: approve. | `6cc8c32` is an ancestor of `main`. `tests/domain/test_candidate_pool.py` is part of the 244 above. The pool is now used by `scoring.py` and the assistant tool registry. | Execute US14QATest. Product decisions listed in #44 (see below). |
| #15 / BYTAN-26 | [PR #103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103), merged as `1def4f3` (head `5c4203e`) on 2026-10-28 by `DEFTileu`, no GitHub review. The full frontend suite (513 tests) and the build were run only by the implementing session. #103's own independent reviewer re-ran frontend typecheck, lint and the schedule tests (8 files, 30 tests) — recorded in its review hand-back, not in the PR body. The reviewer of this package re-ran backend pytest, evals and ruff on `5c4203e` with matching results. Domain function `suggest_alternative_sections`, API field `alternatives`, draft `conflict_alternatives`, assistant tool output and live-agent projection, UI component `ConflictAlternatives`. | On the PR branch: ruff PASSED; pytest **1238 passed, 1 failed** (`tests/api/test_auth.py::test_logout_revokes_only_the_presented_session`, which also fails on clean `main`); AI evals **232 passed**; frontend lint, typecheck, vitest (55 files, 513 tests) and build PASSED; `make api` leaves no diff. Independent review: first pass 1 Blocker + 4 Required, all fixed; re-review approve. | As merged, alternatives show in the chat reply but not on the schedule canvas (they went into `DraftChecks`, which no page renders since #88). Follow-up [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105) adds them to the canvas: frontend lint, typecheck, 514 tests and build PASSED; independent review approve. Manual browser check run on the #105 change (screenshots 01–02). Merge #105; execute US15QATest. |
| #16 / BYTAN-27 | [PR #46](https://github.com/DEFTileu/BYTAN-INF-451/pull/46): `GET/PUT /account/preferences`, migration, build uses saved profile. Reported `395 passed`; migration round trip on SQLite only. First implementation was reported passing without its tests having been run; a fix round preceded review. Review Blocker (saved preferences unused) and Required findings fixed. [PR #98](https://github.com/DEFTileu/BYTAN-INF-451/pull/98) moved storage to `account_preferences` keyed by account; reported `1058 passed`. | `2b7e686` and `789ab85` are on `main`. `tests/api/test_account.py` (preference save, isolation, SDU account, override) is part of the 244 above. No frontend code calls `/account/preferences`. Preferences chosen in the assistant's guided question shape that build only (local run, 2026-10-28). | Product Owner decides whether choosing preferences per build in chat satisfies the story. PostgreSQL migration dry run is not recorded in either PR. Execute US16QATest. |

## Pre-existing failure

`tests/api/test_auth.py::test_logout_revokes_only_the_presented_session` fails on clean `main`
`789ab85` (`assert 200 == 401` after logout). The test passes the session per request with
`cookies=`, and the test client's own cookie jar appears to override it. It came in with PR #99
(session revocation). It is unrelated to Sprint 4 stories and should get its own issue.

## CI and deployment

#42 and #44 passed every GitHub Actions job on their final heads. #46 passed at `a1db13e`; its
final head (`4665645`, a merge-conflict resolution) has no checks. #91, #97, #98 and #103 have no
CI result: all four workflows are `disabled_manually` and nothing has run since 2026-10-06. For
those PRs the numbers above are local runs. Vercel blocks
deployments of commits pushed by `Alpam-tech` because that account is not in the Vercel team.

## Open product decisions

These were recorded in the PRs and need a Product Owner answer, not an agent's guess:

1. **#14:** a course whose sections are all full stays a candidate with `open_section_count = 0`;
   "offered" means at least one section of any kind (PR #44).
2. **#13:** three-way timetable deadlocks are not named as a blocking set (PR #42).
3. **#15:** sections with unknown capacity are never offered, only listed as unconfirmed;
   `POST /timetable/conflicts` takes no preferences, so required free days apply only in draft and
   assistant checks; alternatives are displayed, with no swap button (PR #103).
4. **#16:** there is no account-level preference screen; preferences chosen in chat apply to one
   build and are not saved to the draft or the account profile.

## Workbook checks

- Added `User Story 13`–`16` and `US13QATest`–`US16QATest`, copied from the layout of tab 12, with
  the lecturer's section structure and the Given/When/Then template preserved.
- Linked the title and QA cells of stories #13–#16 (main-tab rows 17–20) to the new tabs.
- Formula count unchanged (49 before and after). Sprint 4 still totals 21 points.
- Every scenario is labelled "Derived". Execution result and approval fields remain TODO(team).
- The workbook is a local preparation artifact. Google Sheet synchronisation remains manual.

## Acceptance record

| Event | Result |
| --- | --- |
| Manual end-to-end sprint demo | TODO(team): run the procedure in demo.md and record observations |
| Derived scenario approval | TODO(team): PO/development team reviews each new QA case |
| Course QA execution | TODO(team): tester, date, fixture/commit and actual result for each scenario |
| Human PR review and merge | #42, #44, #46 and #98 merged to `main` by `DEFTileu`; GitHub records no review on any of them. #103 merged by `DEFTileu` with no GitHub review; #105 awaits review. TODO(team): record who reviewed |
| Product Owner acceptance | TODO(team): accepted/rejected stories and reasons, including the open decisions above |
| Hand-in | TODO(team): lecturer-confirmed date/channel and submission reference |
