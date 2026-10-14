# Sprint 3 — Prerequisites and eligibility

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Prepared for [BYTAN-42](https://bytan.atlassian.net/browse/BYTAN-42). This package records
preparation and verified implementation evidence. The sprint review, Product Owner acceptance,
retrospective and lecturer hand-in have not been recorded as completed.

**Refreshed 2026-10-14 against `main` at `caa0d5c`.** The first version (2026-09-27) was written
while PRs #24–26 were still open. This refresh re-reads GitHub and the repository. Live Jira was
**not** readable in this session (the Atlassian connector had no access to `bytan.atlassian.net`),
so every Jira status below is a dated snapshot, not a current read.

## Delivery status on `main` — read this first

| Story | Jira | PR | What `main` contains |
| --- | --- | --- | --- |
| #9 Prerequisite graph | BYTAN-20 | [#23](https://github.com/DEFTileu/BYTAN-INF-451/pull/23) | **Delivered.** Squash `99fb488`. |
| #10 Eligibility check | BYTAN-21 | [#24](https://github.com/DEFTileu/BYTAN-INF-451/pull/24) | **Delivered.** Squash `4c98b1b`: per-course server verdict, reasons, unavailable/retry state in the catalog. |
| #11 Explain why a course is locked | BYTAN-22 | [#26](https://github.com/DEFTileu/BYTAN-INF-451/pull/26) | **Not on `main`.** Only the baseline reason list from #10 is present. The dedicated explanation with prerequisite navigation exists only on `story/BYTAN-21-catalog-eligibility`. |
| #12 Credit-limit check | BYTAN-23 | [#25](https://github.com/DEFTileu/BYTAN-INF-451/pull/25) | **Not on `main`, and superseded.** The selection credit summary exists only on the story branch. Since 2026-10-07 ([#79](https://github.com/DEFTileu/BYTAN-INF-451/pull/79)) BYTAN deliberately does not enforce credit limits. |

**Why #11 and #12 are missing.** GitHub shows #25 and #26 as `MERGED`, but their base branch was
`story/BYTAN-21-catalog-eligibility`, not `main`. #24 was squash-merged into `main` first
(09:02:38 UTC, 2026-09-27); #25 and #26 were merged into the now-orphaned story branch seconds
later. Their commits (`edc9522`, `7371f64`) are not ancestors of `main`
(`git merge-base --is-ancestor` returns false for both), and the 24-file diff that adds
`CourseLockExplanation`, `SelectionPanel` and the `credit_summary` field of
`POST /api/v1/eligibility/check` is still unmerged.

**Consequence for the hand-in.** Stories #9 and #10 can be demonstrated from `main`. #11 can be
shown only as the reason text from #10. #12 should not be presented as delivered behaviour: its
code is unmerged and the product no longer enforces the limit it checks. Whether to land #25/#26,
re-scope #11/#12 or record #12 as superseded is a team and Product Owner decision, listed in the
checklist below. The 22-point total is the planned estimate, not points delivered.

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
| [sprint-report.md](sprint-report.md) | What was planned and built, with screenshots and a Jira / GitHub / workbook comparison |
| [backlog.md](backlog.md) | Timestamped sprint snapshot from live Jira |
| [implementation-and-qa.md](implementation-and-qa.md) | Verified evidence, review and acceptance gaps |
| [demo.md](demo.md) | Offline demonstration procedure and expected outcomes |
| [retrospective.md](retrospective.md) | Unfilled team retrospective and discussion prompts |
| [next-sprint.md](next-sprint.md) | Proposed Sprint 4 preparation from the existing backlog |
| `../../docs/BYTAN_user_stories.xlsx` | Local graded-template workbook with story/QA tabs 9–12 |

## Human completion checklist

- TODO(team): confirm the hand-in date against the lecturer's grading sheet. Jira describes
  16.10.26 as a planned deadline, but it is not verified as a course deadline here.
- TODO(team): decide what to do about #11 and #12 (see the status table): open a new PR from
  `story/BYTAN-21-catalog-eligibility` against `main`, re-scope, or record #12 as superseded by
  #79. Then reconcile Jira. The sprint-02 package recorded BYTAN-22 and BYTAN-23 as `Готово` on
  2026-10-01, which does not match what is on `main`; correct the board, do not guess.
- TODO(team): execute the course QA scenarios, record actual results and approve derived cases.
- TODO(team): Product Owner Nurdaulet Berdikul attends the sprint review/demo and records
  acceptance or rejection. Planning/demo attendance is a course requirement
  (`docs/lectures/week-01-practice-01.md:54`).
- TODO(team): Scrum Master Toleubek Yerassyl records the retrospective and agreed actions.
- TODO(team): manually synchronize the local workbook with the shared user-story sheet and
  submit the hand-in through the lecturer's confirmed channel. Neither action was performed.

The syllabus specifies seven sprint hand-ins worth 25% and a week-8 midterm
(`docs/syllabus.md:36` and `docs/syllabus.md:39`). It does not verify this sprint's exact date.
