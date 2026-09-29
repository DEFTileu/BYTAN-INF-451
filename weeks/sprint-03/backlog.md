# Sprint 3 backlog snapshot

Snapshot refreshed from live Jira at **2026-09-27 06:46:06 UTC** during BYTAN-42 preparation. Jira remains the
execution tracker. This file is a hand-in snapshot, not a maintained board mirror.
Source: issue descriptions, statuses and comments read through Atlassian MCP for BYTAN-20–23
and BYTAN-42. Refresh immediately before hand-in. The names below preserve Jira planning
ownership; agents implementing work do not replace the human owners.

| Story | Jira | Estimate | Class | Responsible person | Preconditions | Jira status at read |
| --- | --- | --- | --- | --- | --- | --- |
| #9 Prerequisite graph | [BYTAN-20](https://bytan.atlassian.net/browse/BYTAN-20) | 8 / 13 | HC&HV | Toleubek Yerassyl | Story 6 | В процессе проверки |
| #10 Eligibility check | [BYTAN-21](https://bytan.atlassian.net/browse/BYTAN-21) | 8 / 13 | HC&HV | Alpamys Naukan | Stories 7 and 9 | В процессе проверки |
| #11 Explain why a course is locked | [BYTAN-22](https://bytan.atlassian.net/browse/BYTAN-22) | 3 / 13 | LC&HV | Alpamys Naukan | Story 10 | В процессе проверки |
| #12 Credit-limit check | [BYTAN-23](https://bytan.atlassian.net/browse/BYTAN-23) | 3 / 13 | LC&HV | Alpamys Naukan | Stories 4 and 7 | В процессе проверки |

Jira descriptions assign all four stories to Sprint 3 with planned date 16.10.26. Lecturer date
verification is **TODO(team)**. BYTAN-42 is assigned to Yerassyl Toleubek and was `В работе`
at the read. The sprint total is 22 points. Existing HC/LC and HV/LV classifications are retained.

The local workbook adds `User Story 9` / `US9QATest` through `User Story 12` / `US12QATest`.
The main-sheet title and QA cells link to the corresponding tabs. Each QA tab contains derived
happy, failure and boundary scenarios. These are proposed execution scripts, not completed QA
or team-approved additions to acceptance criteria. Existing unrelated cells and formulas remain
unchanged. The shared Google Sheet was not edited.

## Dependencies and readiness notes

- BYTAN-20's merged graph implementation is recorded separately from its stale Jira review
  status. A merged PR does not authorize inventing a Jira transition.
- BYTAN-21 consumes the existing generated eligibility client and the fixture student.
- BYTAN-22 follows BYTAN-21. Its implementation may use a stacked branch while #10 awaits merge.
- BYTAN-23 introduces a generated credit-summary contract and a tentative selection interface.
- Final review/merge readiness and course acceptance must be checked again before submission.
