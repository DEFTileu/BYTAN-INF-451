# Sprint 3 — Prerequisites and eligibility

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Prepared for [BYTAN-42](https://bytan.atlassian.net/browse/BYTAN-42). This package records
preparation and verified implementation evidence. The sprint review, Product Owner acceptance,
retrospective and lecturer hand-in have not been recorded as completed.

## Sprint goal and scope

Enable a student to inspect authoritative course eligibility, understand missing prerequisites
and see whether a tentative selection exceeds the stored semester credit limit.

The scope follows Goal → EPIC → User Story → Feature, as required by
`docs/lectures/week-01-practice-01.md:33`:

- **Project goal:** create an intelligent course registration assistant over the student's study
  plan, transcript and preferences (`docs/project-brief.md`, Project goal).
- **EPICs:** E5 Data & catalog (BYTAN-9) supplies prerequisite data. E3 Eligibility checking
  (BYTAN-7) determines prerequisites, co-requisites and credit limits.
- **Stories:** #9 prerequisite graph, #10 eligibility check, #11 locked-course explanation,
  #12 credit-limit check.
- **Features:** validated graph import and storage, per-course server verdicts, authoritative
  blocking explanations and a server credit summary for a local tentative selection.

The story estimates sum to **22 points** (8 + 8 + 3 + 3). They are existing planning values,
not a new estimate or a claim of completed velocity.

## Package contents

| File | Purpose |
| --- | --- |
| [backlog.md](backlog.md) | Timestamped sprint snapshot from live Jira |
| [implementation-and-qa.md](implementation-and-qa.md) | Verified evidence, review and acceptance gaps |
| [demo.md](demo.md) | Offline demonstration procedure and expected outcomes |
| [retrospective.md](retrospective.md) | Unfilled team retrospective and discussion prompts |
| [next-sprint.md](next-sprint.md) | Proposed Sprint 4 preparation from the existing backlog |
| `../../docs/BYTAN_user_stories.xlsx` | Local graded-template workbook with story/QA tabs 9–12 |

## Human completion checklist

- TODO(team): confirm the hand-in date against the lecturer's grading sheet. Jira describes
  16.10.26 as a planned deadline, but it is not verified as a course deadline here.
- TODO(team): choose a human reviewer when the PR author is `DEFTileu`, review and merge the
  implementation PRs, then reconcile Jira through the normal `/done` workflow.
- TODO(team): execute the course QA scenarios, record actual results and approve derived cases.
- TODO(team): Product Owner Nurdaulet Berdikul attends the sprint review/demo and records
  acceptance or rejection. Planning/demo attendance is a course requirement
  (`docs/lectures/week-01-practice-01.md:54`).
- TODO(team): Scrum Master Toleubek Yerassyl records the retrospective and agreed actions.
- TODO(team): manually synchronize the local workbook with the shared user-story sheet and
  submit the hand-in through the lecturer's confirmed channel. Neither action was performed.

The syllabus specifies seven sprint hand-ins worth 25% and a week-8 midterm
(`docs/syllabus.md:36` and `docs/syllabus.md:39`). It does not verify this sprint's exact date.
