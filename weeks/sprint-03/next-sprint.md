# Next sprint — proposed preparation

Live Jira descriptions read on 2026-09-27 identify the existing Sprint 4 scope below. All four
were `К выполнению` at the read. These are existing backlog items, not new stories or a promise
that the Product Owner has accepted this proposed implementation order.

| Story | Jira | Estimate | Responsible person | Dependency |
| --- | --- | --- | --- | --- |
| #13 Schedule conflict detection | [BYTAN-24](https://bytan.atlassian.net/browse/BYTAN-24) | 8 / 13 | Alpamys Naukan | Stories 4 and 6 |
| #14 Recommendation candidates | [BYTAN-25](https://bytan.atlassian.net/browse/BYTAN-25) | 5 / 13 | Bakdaulet Omirzak | Stories 7 and 10 |
| #15 Suggest alternative sections | [BYTAN-26](https://bytan.atlassian.net/browse/BYTAN-26) | 5 / 13 | Bakdaulet Omirzak | Story 13 |
| #16 Preference profile | [BYTAN-27](https://bytan.atlassian.net/browse/BYTAN-27) | 3 / 13 | Nurdaulet Berdikul | Story 4 |

Total planned estimate: **21 points**. Jira describes 30.10.26 as the planned Sprint 4 date.
Lecturer verification remains TODO(team). BYTAN-27 has no assignee account at the read; invite
Nurdaulet and confirm ownership without guessing his Jira identity.

Proposed sequence for planning: confirm story #10's merge/QA, then run #13 and #14 alongside
independent preference-profile work. Begin #15 after the conflict result contract exists. Define
the API before frontend work and keep each story's contract/client changes in its own PR.

TODO(team): PO confirms priorities; developers confirm estimates/capacity; SM validates
dependencies, assignees and lecturer dates; rotating QA owner creates story/QA tabs 13–16 at
Sprint 4 planning. Account for the syllabus's week-8 midterm (`docs/syllabus.md:39`).
