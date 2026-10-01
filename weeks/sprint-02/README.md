# Sprint 2 — SDU data and course catalog

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Prepared for [BYTAN-41](https://bytan.atlassian.net/browse/BYTAN-41). This package records
preparation and verified implementation evidence. The sprint review, Product Owner acceptance,
retrospective and lecturer hand-in have not been recorded as completed.

This hand-in is prepared **after** the Sprint 3 package (`weeks/sprint-03/`), which was assembled
on 2026-09-27. Sprint 2 ran first; its deliverable is being written last. That ordering is a fact
about this package, not a claim about delivery quality — see [retrospective.md](retrospective.md).

## Sprint goal and scope

Give the project one normalized source of SDU data — catalog, sections, time slots, transcript —
and a catalog screen a student can read and narrow down. Everything downstream (eligibility,
conflicts, timetables, recommendations) reads what this sprint stores.

The scope follows Goal → EPIC → User Story → Feature, as required by
`docs/lectures/week-01-practice-01.md:33`:

- **Project goal:** create an intelligent course registration assistant over the student's study
  plan, transcript and preferences (`docs/project-brief.md`, Project goal).
- **EPIC:** E5 Data & catalog ([BYTAN-9](https://bytan.atlassian.net/browse/BYTAN-9)). All five
  stories of this sprint sit under it; no other EPIC is touched.
- **Stories:** #4 view available courses, #5 SDU data adapter, #6 course catalog data model,
  #7 student profile and transcript, #8 search and filter catalog.
- **Features:** a read-only portal export to a committed JSON fixture, course/section/time-slot
  storage with a validating import, a catalog screen listing lecture and practice sections, a
  student profile with transcript and earned credits, and catalog filters by program, credits and
  weekday.

The story estimates sum to **29 points** (5 + 8 + 8 + 5 + 3) on the out-of-13 scale stated at
`docs/backlog.md:64`. They are existing planning values from `docs/backlog.md:91–95`, not a new
estimate or a claim of completed velocity. BYTAN-41 records the same total and calls this "the
heaviest and riskiest sprint".

## Status at preparation

Read from live Jira on **2026-10-01**. Four of five stories are `Готово`; story #8 is
`В процессе проверки` with its frontend pull request open and unmerged.

| Story | Jira | Jira status | Implementation |
| --- | --- | --- | --- |
| #4 View available courses | [BYTAN-15](https://bytan.atlassian.net/browse/BYTAN-15) | Готово | PR #19 merged |
| #5 SDU data adapter | [BYTAN-16](https://bytan.atlassian.net/browse/BYTAN-16) | Готово | PR #14 and PR #41 merged |
| #6 Course catalog data model | [BYTAN-17](https://bytan.atlassian.net/browse/BYTAN-17) | Готово | PR #15 merged |
| #7 Student profile and transcript | [BYTAN-18](https://bytan.atlassian.net/browse/BYTAN-18) | Готово | PR #17 merged |
| #8 Search and filter catalog | [BYTAN-19](https://bytan.atlassian.net/browse/BYTAN-19) | В процессе проверки | PR #45 merged (backend); **PR #54 open** (frontend) |

Story #8 is therefore **not Done** under `.claude/skills/qa-gate/SKILL.md`, which requires a merged
PR. It is recorded here as it stands rather than as intended. See
[implementation-and-qa.md](implementation-and-qa.md).

## Package contents

| File | Purpose |
| --- | --- |
| [backlog.md](backlog.md) | Timestamped sprint snapshot from live Jira |
| [implementation-and-qa.md](implementation-and-qa.md) | Verified evidence, review and acceptance gaps |
| [demo.md](demo.md) | Offline demonstration procedure and expected outcomes |
| [retrospective.md](retrospective.md) | Unfilled team retrospective and discussion prompts |
| [next-sprint.md](next-sprint.md) | Sprint 3 scope as it was planned from this sprint's position |
| `../../docs/BYTAN_user_stories.xlsx` | Local graded-template workbook with story/QA tabs 4–8 |

## Human completion checklist

- TODO(team): confirm the hand-in date against the lecturer's grading sheet. Jira records 02.10.26
  as the planned deadline for every story of this sprint and for BYTAN-41, but that date is not
  verified against a course source here. `docs/syllabus.md` gives no per-sprint calendar.
- TODO(team): **ask the lecturer whether using real SDU registration data is acceptable and record
  the answer in `docs/project-brief.md`.** BYTAN-41 makes this due this sprint. It is still listed
  as an open question at `docs/project-brief.md:118` and has not been answered. Instructor
  communication goes through university Gmail only, and an agent may draft but never send it.
- TODO(team): review and merge [PR #54](https://github.com/DEFTileu/BYTAN-INF-451/pull/54) for
  story #8, then reconcile BYTAN-19 through the normal `/done` workflow. Nothing marks itself done.
- TODO(team): execute the course QA scenarios in tabs `US4QATest`–`US8QATest`, record actual
  results, tester and date. No scenario in this sprint has a recorded execution result.
- TODO(team): resolve the `US8QATest` Scenario 1 defect described in
  [implementation-and-qa.md](implementation-and-qa.md) — the scenario filters by 3 credits and no
  3-credit course exists in the fixture.
- TODO(team): Product Owner attends the sprint review/demo and records acceptance or rejection.
  Planning/demo attendance is a course requirement (`docs/lectures/week-01-practice-01.md:54`).
- TODO(team): Scrum Master Toleubek Yerassyl records the retrospective and agreed actions.
- TODO(team): drop the stale `needs-assignee` label from BYTAN-19, which has been assigned to
  Nurdaulet Berdikul since 2026-09-25.
- TODO(team): manually synchronize the local workbook with the shared user-story sheet and submit
  the hand-in through the lecturer's confirmed channel. Neither action was performed.
- TODO(team): the Sprint 1 hand-in (BYTAN-40) is not on `main`; it exists only on the unmerged
  branch `docs/BYTAN-40-sprint-01-hand-in`, so `weeks/` currently holds no `sprint-01` package.
  Decide whether D1 is submitted before or alongside D2.

The syllabus specifies seven sprint hand-ins worth 25% and a week-8 midterm
(`docs/syllabus.md:36` and `docs/syllabus.md:39`). It does not verify this sprint's exact date.
