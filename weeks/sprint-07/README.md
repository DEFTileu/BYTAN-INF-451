# Sprint 7 — Integration, QA and defence (final sprint)

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

This is the last of the seven sprint hand-ins (`docs/syllabus.md:36`). It closes the project: it
records what the product does on `main` today, how it was verified, and how it will be defended.
Facts were collected from Git history, the repository and production on 2026-11-26. Sprint review,
Product Owner acceptance, the retrospective and the lecturer hand-in are not recorded as done.

## Sprint goal and scope

Integrate the semester planner into one finished product, verify it end to end on production, and
prepare the final documentation, demo and presentation.

The scope follows Goal → EPIC → User Story → Feature (`docs/lectures/week-01-practice-01.md:33`):

- **Project goal:** an intelligent course registration assistant over the student's study plan,
  transcript and preferences (`docs/project-brief.md`, Project goal).
- **EPICs:** E4 Registration assistant (BYTAN-8), E7 Platform, accounts and registration flow
  (BYTAN-11), E6 Project management artifacts (BYTAN-10).
- **Stories planned for Sprint 7** (`docs/backlog.md`, 18 points):

| # | Story | Points | Responsible | Outcome |
|---|---|---|---|---|
| 24 | End-to-end registration | 8 | Tileuzhan Sairanbek | Delivered as the registration checklist (“Done”). By policy BYTAN never submits to the SDU portal (`CLAUDE.md` §4.6) |
| 25 | Admin: catalog and registration window | 5 | Toleubek Yerassyl | Not built. Catalog and seats come read-only from SDU |
| 26 | Final documentation and demo | 5 | Nurdaulet Berdikul | This package, the demo script and the final presentation |

- **Features:** no new product code. The integrated planner shipped at the end of Sprint 6
  (#152, 26.11). Sprint 7 verifies it end to end on production and delivers the final
  documentation, demo script and presentation.

## Package contents

| File | Purpose |
| --- | --- |
| [project-summary.md](project-summary.md) | The whole project: sprint-by-sprint delivery, product, architecture, design, numbers |
| [implementation-and-qa.md](implementation-and-qa.md) | Sprint 7 changes, verification evidence, known defects and limitations |
| [demo.md](demo.md) | Live demo script for the final presentation |
| [presentation.md](presentation.md) | The final deck: link and slide-by-slide outline |
| [retrospective.md](retrospective.md) | Project retrospective: observed facts and prompts for the team |

## Human completion checklist

- TODO(team): confirm the hand-in date. `docs/backlog.md` derives 11.12.26 for Sprint 7 from two
  deadlines in the sheet; it is not confirmed by the lecturer here. The final presentation is in
  week 15 (`docs/syllabus.md:39`).
- TODO(team): Product Owner Nurdaulet Berdikul records acceptance or rejection of stories 24–26
  after the sprint review.
- TODO(team): Scrum Master Toleubek Yerassyl records the project retrospective
  ([retrospective.md](retrospective.md)).
- TODO(team): reconcile Jira (BYTAN) and the shared user-story sheet with this package. Jira was
  not readable from the agent session that prepared it, so no board state is claimed here.
- TODO(team): rehearse [demo.md](demo.md) on production with a real SDU account and on a phone.
- TODO(team): submit the hand-in through the lecturer’s confirmed channel.
