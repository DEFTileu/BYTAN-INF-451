# Next sprint — Sprint 3 scope

This section records what Sprint 3 was planned to contain from Sprint 2's position. Unusually for a
"next sprint" section, **Sprint 3 has already been delivered**: all four stories and its hand-in
BYTAN-42 read `Готово` in live Jira on 2026-10-01, and its package is in `weeks/sprint-03/`. This
file therefore states the plan and its actual outcome side by side rather than pretending the work
is ahead of us. The ordering is itself a retrospective item — see [retrospective.md](retrospective.md).

| Story | Jira | Estimate | Class | Responsible person | Dependency | Status on 2026-10-01 |
| --- | --- | --- | --- | --- | --- | --- |
| #9 Prerequisite graph | [BYTAN-20](https://bytan.atlassian.net/browse/BYTAN-20) | 8 / 13 | HC&HV | Toleubek Yerassyl | Story 6 | Готово |
| #10 Eligibility check | [BYTAN-21](https://bytan.atlassian.net/browse/BYTAN-21) | 8 / 13 | HC&HV | Alpamys Naukan | Stories 7 and 9 | Готово |
| #11 Explain why a course is locked | [BYTAN-22](https://bytan.atlassian.net/browse/BYTAN-22) | 3 / 13 | LC&HV | Alpamys Naukan | Story 10 | Готово |
| #12 Credit-limit check | [BYTAN-23](https://bytan.atlassian.net/browse/BYTAN-23) | 3 / 13 | LC&HV | Alpamys Naukan | Stories 4 and 7 | Готово |

Total planned estimate: **22 points**, down from Sprint 2's 29. Jira records 16.10.26 as the
planned Sprint 3 date. Lecturer verification remains TODO(team).

## How Sprint 2 fed it

Every Sprint 3 dependency traces back to this sprint, which is why the cost of four HC&HV stories
was accepted up front:

- #9 stores prerequisites against the catalog that #6 created.
- #10 computes eligibility from #7's transcript and #9's graph.
- #11 explains #10's verdict on the catalog screen that #4 built.
- #12 checks a tentative selection against the credit limit stored by #7.

The sprint goal — one normalized source of SDU data — held. No Sprint 3 story needed the adapter
reopened.

## Carried out of Sprint 2 into the next planning session

These are not new stories. They are the loose ends this package found, and each needs a human
decision before it becomes a Jira issue.

- **Story #8 is not finished.** [PR #54](https://github.com/DEFTileu/BYTAN-INF-451/pull/54) needs
  human review and merge, then BYTAN-19 needs `/done`. Until then Sprint 2 has 26 of its 29 points
  delivered, not 29.
- **`US8QATest` Scenario 1 cannot pass as written** — it filters by 3 credits and the fixture has
  none. Amend the scenario or the fixture.
- **A catalog facets endpoint** (distinct departments and credit values, plus the catalog total)
  would remove the 100-course cap the filter option lists currently inherit. Recorded as a TODO in
  the source with no issue key, because an agent should not open a Jira issue unilaterally.
- **The lecturer question on real SDU data** is still unanswered and was due this sprint.
- **The Sprint 1 hand-in** is unmerged on `docs/BYTAN-40-sprint-01-hand-in`.
- **Board hygiene:** EPIC BYTAN-9 is still `К выполнению` with four of seven children `Готово`,
  and BYTAN-19 still carries `needs-assignee`.

## For the planning session

TODO(team): PO confirms priorities; developers confirm estimates and capacity against the observed
29-point sprint; SM validates dependencies, assignees and lecturer dates; the rotating QA owner
confirms the story/QA tabs for the sprint being planned. Account for the syllabus's week-8 midterm
(`docs/syllabus.md:39`) when committing capacity.
