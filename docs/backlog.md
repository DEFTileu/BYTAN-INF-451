# Product backlog — mirror of the BYTAN user-story sheet

Source of truth: <https://docs.google.com/spreadsheets/d/1ESr--O2f3eqb9-60THlUHsBDp0n42Z8FidnnsC8jBNQ/edit?gid=0#gid=0>
(sheet `Sheet1`). This file is a **snapshot** — re-sync it whenever the sheet changes.
Last synced: 2026-09-10.

## Columns in our sheet (A–N)

`#story` · `story_title` · `story description` · `story_estimation / range out of __` ·
`HC&HV` · `LC&HV` · `HC&LV` · `LC&LV` · `User_role` · `Pre-Requirements` · `QATest` ·
`Responsible person in a team` · `Iteration` · `Deadline`

## Priority legend (from the sheet's Remarks block)

| Class | Meaning | Action |
|---|---|---|
| HC&HV | High Cost & High Value | **Do Later** |
| LC&HV | Low Cost & High Value | **Do Now** |
| HC&LV | High Cost & Low Value | **Never Do** |
| LC&LV | Low Cost & Low Value | **Do much Later** |

Note: the lecture slide spells HC/LC as *Complexity*, our sheet as *Cost*. We follow the sheet's
wording, and the four-quadrant meaning is identical.

## Current stories

| # | Title | Description | Est. | Class | User role | Pre-Req | QA Test | Responsible | Iter. | Deadline |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Register page | As a student I want to register with my own account | — | LC&HV | Student | "Student must…" | — | Bakosh (Bakdaulet) | 1 | 18.09.26 |
| 2 | Login page | As a student I want to log in to my account so I can access the system | — | LC&HV | Student | "Student must…" | — | Bakosh (Bakdaulet) | 1 | 18.09.26 |
| 3 | Home page | As a student I want to see ability of web site | — | LC&HV | Student | "Student must…" | — | Nurda (Nurdaulet) | 1 | 20.09.26 |
| 4 | View available courses | As a student I want to see a list of all available courses for the semester | — | HC&HV | Student | "Student must…" | — | Tikow (Tileuzhan) | 2 | 02.10.26 |

Rows 5–9 exist but are empty.

## Gaps to close before the sprint 1 hand-in

- `story_estimation / range out of __` is empty in **all** rows — the lecturer's template requires
  a number (e.g. `5 / 10`).
- `QATest` is empty in all rows. In the lecturer's template this cell is a **hyperlink to a
  `USNQATest` tab** with Given/When/Then scenarios, not a sentence — see `docs/story-template.md`.
- Our sheet has only the `main` tab. The template also expects a `User Story N` detail tab and a
  `USNQATest` tab **per story** (responsibilities, constraints, tags, test scripts, maintenance,
  stakeholders). Create them for the current sprint's stories at least.
- `story_title` should be a hyperlink to that story's detail tab.
- `Pre-Requirements` is truncated ("Student must") — finish the sentence per story.
- `User_role` is `Student` everywhere. Our project also needs **Academic advisor** and
  **Administrator/Registrar** stories (see roles section in `docs/project-brief.md`).
- Stories 1–4 are generic web-app plumbing. None of the four graded capability areas
  (recommendation, schedule conflict detection, eligibility checking, chatbot) has a story yet.
- Names in `Responsible person` are nicknames — use full names or fixed short forms consistently.
  Known mapping: `Bakosh` = Bakdaulet Omirzak, `Nurda` = Nurdaulet Berdikul, `Tikow` = Tileuzhan Sairanbek.

---

# Proposed backlog (draft by agent, 2026-09-10 — for team approval)

Built as a workbook: **`docs/BYTAN_user_stories.xlsx`** — 18 sheets (`main`, `sprints`, and a
`User Story N` + `USNQATest` pair for every story of sprints 1–2), following the lecturer's
template (`docs/story-template.md`).

Numbering keeps the four stories that already exist in the live sheet: 1 Register page,
2 Login page, 3 Home page, 4 View available courses. Everything from 5 up is new.
Estimation scale: **story points out of 13**. Priority class uses the sheet's Cost/Value legend.

## Sprint calendar

Derived from the deadlines already in the sheet (18.09 and 02.10 → 2-week sprints).
**Check against the grading sheet and the lecturer before committing to these dates.**

| Sprint | Deadline | Theme | Points |
|---|---|---|---|
| 1 | 18-20.09.26 | Auth and project skeleton | 8 |
| 2 | 02.10.26 | SDU data + course catalog | 29 |
| 3 | 16.10.26 | Prerequisites and eligibility | 22 |
| 4 | 30.10.26 | Timetable conflicts | 21 |
| 5 | 13.11.26 | Recommendations + timetable builder | 24 |
| 6 | 27.11.26 | Registration chatbot | 21 |
| 7 | 11.12.26 | Integration, QA, defence | 18 |

## Stories

Full `QA Test` scenarios (Given/When/Then), responsibilities, constraints, tags and maintenance
tasks for stories 1–8 live in the workbook's per-story tabs, not in this table.

| # | Title | Description | Est. | Class | User role | Pre-Requirements | Responsible | Sprint | Deadline |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Register page *(detail tabs)* | As a student I want to register with my own account so I can use the assistant | 3 | LC&HV | Student | Web project skeleton runs | Bakdaulet Omirzak | 1 | 18.09.26 |
| 2 | Login page *(detail tabs)* | As a student I want to log in to my account so I can access the system | 3 | LC&HV | Student | Story 1 is done | Bakdaulet Omirzak | 1 | 18.09.26 |
| 3 | Home page *(detail tabs)* | As a student I want to see what the site can do so I know where to start | 2 | LC&HV | Student | Story 2 is done | Nurdaulet Berdikul | 1 | 20.09.26 |
| 4 | View available courses *(detail tabs)* | As a student I want to see a list of all courses offered this semester | 5 | HC&HV | Student | Stories 2 and 6 are done | Tileuzhan Sairanbek | 2 | 02.10.26 |
| 5 | SDU data adapter *(detail tabs)* | As a developer I want a read-only export of SDU portal data as a normalized JSON fixture so the project works offline | 8 | HC&HV | Administrator | Registration window is open | Tileuzhan Sairanbek | 2 | 02.10.26 |
| 6 | Course catalog data model *(detail tabs)* | As a developer I want courses, sections and time slots stored so every feature reads one source | 8 | HC&HV | Administrator | Story 5 is done | Toleubek Yerassyl | 2 | 02.10.26 |
| 7 | Student profile and transcript *(detail tabs)* | As a student I want my program, completed courses and earned credits stored so the system can reason about me | 5 | HC&HV | Student | Story 6 is done | Toleubek Yerassyl | 2 | 02.10.26 |
| 8 | Search and filter catalog *(detail tabs)* | As a student I want to filter courses by program, credits and weekday so I find relevant ones fast | 3 | LC&HV | Student | Story 4 is done | Nurdaulet Berdikul | 2 | 02.10.26 |
| 9 | Prerequisite graph | As a developer I want prerequisites and co-requisites stored as a graph so eligibility can be computed | 8 | HC&HV | Administrator | Story 6 is done | Toleubek Yerassyl | 3 | 16.10.26 |
| 10 | Eligibility check | As a student I want to see whether I am allowed to take a course before I pick it | 8 | HC&HV | Student | Stories 7 and 9 are done | Alpamys Naukan | 3 | 16.10.26 |
| 11 | Explain why a course is locked | As a student I want to see which prerequisite I am missing so I know what to take first | 3 | LC&HV | Student | Story 10 is done | Alpamys Naukan | 3 | 16.10.26 |
| 12 | Credit-limit check | As a student I want a warning when my selection exceeds the semester credit limit | 3 | LC&HV | Student | Stories 4 and 7 are done | Alpamys Naukan | 3 | 16.10.26 |
| 13 | Timetable conflict detection | As a student I want overlapping sections in my selection flagged so I do not register into a clash | 8 | HC&HV | Student | Stories 4 and 6 are done | Alpamys Naukan | 4 | 30.10.26 |
| 14 | Recommendation candidates | As a student I want the system to build the pool of courses I could take before ranking them | 5 | HC&HV | Student | Stories 7 and 10 are done | Bakdaulet Omirzak | 4 | 30.10.26 |
| 15 | Suggest alternative sections | As a student I want an alternative section offered when a conflict is found | 5 | HC&HV | Student | Story 13 is done | Bakdaulet Omirzak | 4 | 30.10.26 |
| 16 | Preference profile | As a student I want to set my preferences so the timetable fits my life | 3 | LC&HV | Student | Story 4 is done | Nurdaulet Berdikul | 4 | 30.10.26 |
| 17 | Recommendation ranking | As a student I want recommended courses ordered by how well they fit my plan and credit budget | 8 | HC&HV | Student | Story 14 is done | Bakdaulet Omirzak | 5 | 13.11.26 |
| 18 | Timetable builder | As a student I want complete conflict-free timetables, one lecture and one practice per course, ranked by my preferences | 8 | HC&HV | Student | Stories 13 and 16 are done | Alpamys Naukan | 5 | 13.11.26 |
| 19 | Chatbot skeleton and intents | As a student I want the chatbot to understand what I am asking about so it routes me to the right answer | 5 | LC&HV | Student | Story 4 is done | Tileuzhan Sairanbek | 5 | 13.11.26 |
| 20 | Explain a recommendation | As a student I want to know why a course was recommended so I can trust the suggestion | 3 | LC&HV | Student | Story 17 is done | Bakdaulet Omirzak | 5 | 13.11.26 |
| 21 | Chatbot Q&A over the engines | As a student I want to ask what I can take this semester and get a real answer | 8 | HC&HV | Student | Stories 10, 17 and 19 are done | Tileuzhan Sairanbek | 6 | 27.11.26 |
| 22 | Chatbot builds a cart | As a student I want the chatbot to add courses to my registration cart and warn about conflicts (helper: Nurdaulet Berdikul) | 8 | HC&HV | Student | Stories 13 and 21 are done | Tileuzhan Sairanbek | 6 | 27.11.26 |
| 23 | Advisor review | As an academic advisor I want to review a student's plan and approve or reject it | 5 | LC&HV | Academic advisor | Stories 10 and 17 are done | Nurdaulet Berdikul | 6 | 27.11.26 |
| 24 | End-to-end registration | As a student I want to submit my final selection and get a confirmation, written to our database only | 8 | HC&HV | Student | Stories 12, 18 and 22 are done | Tileuzhan Sairanbek | 7 | 11.12.26 |
| 25 | Admin: catalog and registration window | As an administrator I want to edit the catalog and open or close the registration period | 5 | LC&HV | Administrator | Story 6 is done | Toleubek Yerassyl | 7 | 11.12.26 |
| 26 | Final documentation and demo | As a team we want the final report and presentation ready (helper: Toleubek Yerassyl) | 5 | LC&HV | Administrator | Story 24 is done | Nurdaulet Berdikul | 7 | 11.12.26 |

## Load per person (story points)

The workbook computes this live with `SUMIFS` over the `main` tab — edit `main`, the `sprints`
tab follows. Values below are the same numbers at the time of writing.

| Sprint | Bakdaulet | Nurdaulet | Toleubek | Alpamys | Tileuzhan | Total |
|---|---|---|---|---|---|---|
| 1 | 6 | 2 | — | — | — | 8 |
| 2 | — | 3 | 13 | — | 13 | 29 |
| 3 | — | — | 8 | 14 | — | 22 |
| 4 | 10 | 3 | — | 8 | — | 21 |
| 5 | 11 | — | — | 8 | 5 | 24 |
| 6 | — | 5 | — | — | 16 | 21 |
| 7 | — | 5 | 5 | — | 8 | 18 |
| **Total** | **27** | **18** | **26** | **30** | **42** | **143** |

## Notes on the proposal

- Sprint 2 is the heaviest (29) and the riskiest: the SDU adapter and the data model both land
  there and everything downstream is blocked until they exist. If it slips, move story 8
  (search and filter), not the adapter.
- Tileuzhan carries the most (42) — adapter, catalog page, chatbot, end-to-end. Story 4 (view
  available courses, 5 points) is the easiest one to hand over if that proves too much; it is
  already assigned to him in the live sheet, so the team should decide, not the agent.
- Nothing is estimated above 8: the two 13-point items were split (14 → 17 for recommendations,
  19 → 21 for the chatbot).
- Stories 22 and 26 had two responsible people in the earlier draft. The template allows one, so
  the second name moved into the description as a helper.
- HC&LV / LC&LV are deliberately empty: per the legend those mean *Never Do* / *Do much Later*.
