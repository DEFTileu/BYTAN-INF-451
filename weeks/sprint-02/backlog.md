# Sprint 2 backlog snapshot

Snapshot read from live Jira on **2026-10-01** during BYTAN-41 preparation. Jira remains the
execution tracker. This file is a hand-in snapshot, not a maintained board mirror.
Source: issue fields, statuses, parents and changelog read through Atlassian MCP for BYTAN-15–19
and BYTAN-41, plus `docs/backlog.md` for the graded-template columns. Refresh immediately before
hand-in. The names below preserve Jira planning ownership; agents implementing work do not replace
the human owners.

| Story | Jira | Estimate | Class | Responsible person | Preconditions | Jira status at read |
| --- | --- | --- | --- | --- | --- | --- |
| #4 View available courses | [BYTAN-15](https://bytan.atlassian.net/browse/BYTAN-15) | 5 / 13 | HC&HV | Tileuzhan Sairanbek | Stories 2 and 6 | Готово |
| #5 SDU data adapter | [BYTAN-16](https://bytan.atlassian.net/browse/BYTAN-16) | 8 / 13 | HC&HV | Tileuzhan Sairanbek | Registration window is open | Готово |
| #6 Course catalog data model | [BYTAN-17](https://bytan.atlassian.net/browse/BYTAN-17) | 8 / 13 | HC&HV | Toleubek Yerassyl | Story 5 | Готово |
| #7 Student profile and transcript | [BYTAN-18](https://bytan.atlassian.net/browse/BYTAN-18) | 5 / 13 | HC&HV | Toleubek Yerassyl | Story 6 | Готово |
| #8 Search and filter catalog | [BYTAN-19](https://bytan.atlassian.net/browse/BYTAN-19) | 3 / 13 | LC&HV | Nurdaulet Berdikul | Story 4 | В процессе проверки |

All five stories are children of EPIC [BYTAN-9](https://bytan.atlassian.net/browse/BYTAN-9)
"E5. Data and catalog". Jira records 02.10.26 as the planned date for all five and for BYTAN-41.
Lecturer date verification is **TODO(team)**. BYTAN-41 is assigned to Yerassyl Toleubek and was
`В работе` at the read. The sprint total is 29 points. Estimates, classes, owners and
preconditions are retained from `docs/backlog.md:91–95`; the out-of-13 scale is stated at
`docs/backlog.md:64` and the HC/LC HV/LV priority legend at `docs/backlog.md:13–23`. Note that the
live-sheet mirror table at `docs/backlog.md:27–32` stops at story 4 and has an empty estimate
column — closing that gap in the shared sheet is part of the synchronization TODO(team) below.

Four stories carry HC&HV ("High Cost & High Value → Do Later" in the sheet's legend) yet were
scheduled early. That is deliberate and recorded in BYTAN-41: the adapter and the data model block
everything downstream, so cost was accepted rather than deferred. The one LC&HV story, #8, was the
declared drop candidate.

The local workbook `docs/BYTAN_user_stories.xlsx` already contains `User Story 4` / `US4QATest`
through `User Story 8` / `US8QATest`. Each QA tab holds the lecturer's template plus two
Given/When/Then scenarios. **No tab records an executed result, tester or date.** The shared Google
Sheet was not edited.

## Dependencies and readiness notes

- #5 (adapter) and #6 (data model) are the sprint's critical path. BYTAN-41 records the standing
  instruction that if the sprint slips, #8 is dropped rather than either of them.
- #5 was delivered in two parts: the transcript/study-plan half first, then sections and time
  slots. Both are merged.
- #6's import depends on #5's fixture format; #7 depends on #6's storage; #4 renders what #6
  stores; #8 narrows what #4 renders.
- #8 shipped in two halves as well: the server-side filter contract is merged, the filter UI is
  not. This split is why the story is `В процессе проверки` rather than `Готово`.
- #5's precondition, "registration window is open", is an external condition outside the team's
  control. The committed `fixtures/synthetic/` dataset is what keeps the project runnable when it
  is closed.
- Final review/merge readiness and course acceptance must be checked again before submission.

## Board hygiene observed at the read

- BYTAN-19 still carries the `needs-assignee` label although it has had an assignee since
  2026-09-25.
- The EPIC BYTAN-9 is itself still `К выполнению`. Four of its seven children are `Готово`
  (BYTAN-15–18); BYTAN-19 is `В процессе проверки`, and it also carries BYTAN-36 (`К выполнению`)
  and BYTAN-74 (`В процессе проверки`) from later sprints, which is why it cannot close yet.
- BYTAN-19's status moved `К выполнению → В работе → В процессе проверки` on 2026-09-30 and
  2026-10-01 under the account Naukan Alpamys. Recorded as observed; no attribution is inferred
  beyond the changelog.
