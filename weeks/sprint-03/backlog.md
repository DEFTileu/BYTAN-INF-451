# Sprint 3 backlog snapshot

Jira columns come from a read at **2026-09-27 06:46:06 UTC** during BYTAN-42 preparation; the
GitHub column was refreshed on **2026-10-14** against `main` at `caa0d5c`. Jira remains the
execution tracker. This file is a hand-in snapshot, not a maintained board mirror. Live Jira
could not be read on 2026-10-14 (the Atlassian connector had no access to
`bytan.atlassian.net`), so the Jira status below is stale.
Source: issue descriptions, statuses and comments read through Atlassian MCP for BYTAN-20–23
and BYTAN-42; PR state and ancestry from `gh` and `git`. Refresh immediately before hand-in. The names below preserve Jira planning
ownership; agents implementing work do not replace the human owners.

| Story | Jira | Estimate | Class | Responsible person | Preconditions | Jira status at 2026-09-27 read | On `main` (2026-10-14) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #9 Prerequisite graph | [BYTAN-20](https://bytan.atlassian.net/browse/BYTAN-20) | 8 / 13 | HC&HV | Toleubek Yerassyl | Story 6 | В процессе проверки | Yes — PR #23 |
| #10 Eligibility check | [BYTAN-21](https://bytan.atlassian.net/browse/BYTAN-21) | 8 / 13 | HC&HV | Alpamys Naukan | Stories 7 and 9 | В процессе проверки | Yes — PR #24 |
| #11 Explain why a course is locked | [BYTAN-22](https://bytan.atlassian.net/browse/BYTAN-22) | 3 / 13 | LC&HV | Alpamys Naukan | Story 10 | В процессе проверки | **Not yet** — PR #26 merged into a stacked branch; re-landed in open draft PR #89 |
| #12 Credit-limit check | [BYTAN-23](https://bytan.atlassian.net/browse/BYTAN-23) | 3 / 13 | LC&HV | Alpamys Naukan | Stories 4 and 7 | В процессе проверки | **Not yet** — PR #25 merged into a stacked branch; re-landed, advisory only, in open draft PR #90 (#79 removed enforcement) |

Jira descriptions assign all four stories to Sprint 3 with planned date 16.10.26. Lecturer date
verification is **TODO(team)**. BYTAN-42 is assigned to Yerassyl Toleubek and was `В работе`
at the read. The sprint total is 22 points. Existing HC/LC and HV/LV classifications are retained.

The local workbook adds `User Story 9` / `US9QATest` through `User Story 12` / `US12QATest`.
The main-sheet title and QA cells link to the corresponding tabs. Each QA tab contains derived
happy, failure and boundary scenarios. These are proposed execution scripts, not completed QA
or team-approved additions to acceptance criteria. Existing unrelated cells and formulas remain
unchanged. The shared Google Sheet was not edited.

## Dependencies and readiness notes

- BYTAN-20's and BYTAN-21's implementations are on `main` (PRs #23 and #24).
- BYTAN-22 and BYTAN-23 were stacked on BYTAN-21's branch. #24 was squash-merged first, so #25
  and #26 landed in the orphaned story branch and never reached `main` (see README). GitHub
  still labels them `MERGED`.
- Draft PRs #89 (BYTAN-22) and #90 (BYTAN-23) re-land both stories on `main` as of 2026-10-15.
  Neither is merged. Both were independently reviewed (approve), and both list the reviewer's
  non-blocking suggestions.
- `docs/registration-foundation.md` (from PR #79, 2026-10-07) states that BYTAN no longer
  enforces semester credit limits. PR #90 therefore returns only an advisory total and says so in
  the docs; whether to accept that is a Product Owner decision, not something to infer.
- The sprint-02 package (`../sprint-02/next-sprint.md`) recorded all four stories as `Готово` on
  2026-10-01. For BYTAN-22 and BYTAN-23 that does not match `main`. Re-read live Jira and
  correct the board; do not mirror either snapshot as fact.
- Final review/merge readiness and course acceptance must be checked again before submission.
