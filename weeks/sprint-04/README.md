# Sprint 4 — Timetable conflicts

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Prepared on **2026-10-28** against `main` at `789ab85`, updated the same day after PR
[#103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103) merged (`main` at `1def4f3`), with the open follow-up PR [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105). This package records preparation and
verified implementation evidence. The sprint review, Product Owner acceptance, retrospective and
lecturer hand-in have not been recorded as completed.

Live Jira was **not** readable while this package was prepared: the Atlassian connector had no
access to `bytan.atlassian.net`. No Jira status below is a current read. Story scope, estimates
and owners come from the local copy of the user-story sheet (`docs/BYTAN_user_stories.xlsx`, main
tab, stories #13–#16 on rows 17–20) and the Sprint 4 preparation recorded in
`../sprint-03/next-sprint.md`. The shared Google Sheet remains the source of truth. GitHub and the repository were
read directly.

## Delivery status — read this first

| Story | Jira | PR | State |
| --- | --- | --- | --- |
| #13 Timetable conflict detection | BYTAN-24 | [#42](https://github.com/DEFTileu/BYTAN-INF-451/pull/42) | **On `main`** (`0733f8d`, merged 2026-09-30). Most of the engine was already on `main` from the repository setup (#1); #42 closed two gaps: a repeated section no longer conflicts with itself, and a same-course lecture/practice blocking pair is now named. Follow-up [#97](https://github.com/DEFTileu/BYTAN-INF-451/pull/97) (2026-10-25) reports incomplete timetable data instead of proven unavailability. |
| #14 Recommendation candidates | BYTAN-25 | [#44](https://github.com/DEFTileu/BYTAN-INF-451/pull/44) | **On `main`** (`6cc8c32`, merged 2026-09-30). Pure candidate-pool function before ranking. Ranking (`scoring.py`) and the assistant's recommendation tool now consume it; [#91](https://github.com/DEFTileu/BYTAN-INF-451/pull/91) (2026-10-25) aligned unlock explanations with real prerequisites. |
| #15 Suggest alternative sections | BYTAN-26 | [#103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103) | **On `main`** (`1def4f3`, merged 2026-10-28 17:46 UTC by `DEFTileu`, 9 minutes after it was opened; no GitHub review recorded). Replacement sections for every conflicting section, in the conflicts API, draft validation, the assistant and its chat reply. Independent agent review: approve after one round of fixes. Showing them on the schedule canvas is the open follow-up [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105). |
| #16 Preference profile | BYTAN-27 | [#46](https://github.com/DEFTileu/BYTAN-INF-451/pull/46) | **On `main`, backend only** (`2b7e686`, merged 2026-09-30): save/read preferences per account, timetable build uses them. [#98](https://github.com/DEFTileu/BYTAN-INF-451/pull/98) (2026-10-25) keyed them by account so SDU accounts can save. No screen calls `/account/preferences`. In the UI, preferences are chosen through the assistant's guided question when a timetable is built (screenshot 03); they shape that build, are kept only in the chat's conversation state, and are saved neither to the draft nor to the account profile (checked 2026-10-28 on a local run). A `DraftPreferences` panel component exists (PR #76) but no page renders it. |

**Points.** The planned total is **21** (8 + 5 + 5 + 3, sheet column D). On `main` today: 21 of 21
(#13–#16). These are planned estimates of stories whose code
exists, not accepted velocity — course QA and Product Owner acceptance are still open.

**Timing.** The code for #13, #14 and #16 was merged on 2026-09-30, during Sprint 2–3 work and
before Sprint 4 started. Within Sprint 4, PR #103 for #15 was opened and merged (2026-10-28), and the
follow-ups #91, #97 and #98 were merged (see [sprint-report.md](sprint-report.md)).

**SHAs.** The SHAs above are the commits on `main`. GitHub lists different merge commits for #42,
#44 and #46 (`c94d439`, `b5402ec`, `8799d7c`) because `main`'s history was rewritten (dated 2026-09-30 only by the
name of the `backup/main-before-trailer-cleanup-2026-09-30` branch); the trees are identical.

**Deployment.** Vercel blocks deployments of commits pushed by `Alpam-tech` ("is not a member of
this team" — bot comment on #103). The same block is recorded in the unmerged Sprint 3 refresh
(branch `origin/codex/sprint-03-package-refresh`, `weeks/sprint-03/README.md`); it is not fixed.

## Sprint goal and scope

Let a student see timetable clashes in a selection, get a replacement section when a clash is
found, keep timetable preferences, and have the candidate pool ready for ranking.

The scope follows Goal → EPIC → User Story → Feature, as required by
`docs/lectures/week-01-practice-01.md:33`:

- **Project goal:** create an intelligent course registration assistant over the student's study
  plan, transcript and preferences (`docs/project-brief.md`, Project goal).
- **EPICs:** E2 Schedule conflict detection (BYTAN-6) — "Detect timetable overlaps between
  selected sections and propose alternatives" (`docs/project-brief.md:53`) — covers #13 and #15.
  #14 feeds recommendations and #16 feeds the timetable builder (Sprint 5).
- **Stories:** #13 conflict detection, #14 recommendation candidates, #15 alternative sections,
  #16 preference profile.
- **Features:** conflict pairs with slots and named blocking pairs; a deterministic candidate pool
  with exclusion reasons; replacement sections with seats and unconfirmed candidates; a per-account
  preference profile used by the timetable builder.

## Package contents

| File | Purpose |
| --- | --- |
| [sprint-report.md](sprint-report.md) | What was planned and built, with screenshots and a sheet / Jira / GitHub comparison |
| [sprint-4-report.pdf](sprint-4-report.pdf) | The same report as a PDF for hand-in |
| [screenshots/](screenshots) | Six screenshots of the Sprint 4 features from a local run |
| [backlog.md](backlog.md) | Sprint snapshot from the local user-story workbook and GitHub |
| [implementation-and-qa.md](implementation-and-qa.md) | Verified evidence, review and acceptance gaps |
| [demo.md](demo.md) | Offline demonstration procedure and expected outcomes |
| [retrospective.md](retrospective.md) | Unfilled team retrospective and discussion prompts |
| [next-sprint.md](next-sprint.md) | Proposed Sprint 5 preparation from the existing backlog |
| `../../docs/BYTAN_user_stories.xlsx` | Local graded-template workbook with story/QA tabs 13–16 |

## Human completion checklist

- TODO(team): review and merge [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105) (alternatives on the schedule canvas; reviewer requested:
  `DEFTileu`), then run `/done BYTAN-26`. Record who reviewed #103, which merged without a GitHub
  review.
- TODO(team): read live Jira for BYTAN-24–27 and the Sprint 4 hand-in issue, and reconcile. Post
  the derived acceptance criteria from #42, #44, #46 and #103 to their issues or correct them.
- TODO(team): Product Owner confirms the open decisions listed in
  [implementation-and-qa.md](implementation-and-qa.md#open-product-decisions).
- TODO(team): confirm the hand-in date. The sheet gives 30.10.26 for Sprint 4; it is not verified
  against the lecturer's grading sheet here.
- TODO(team): fix the Vercel block (add `Alpam-tech` to the Vercel team or deploy from the
  owner's account).
- TODO(team): execute US13QATest–US16QATest and record actual results.
- TODO(team): Product Owner Nurdaulet Berdikul attends the sprint review/demo and records
  acceptance or rejection (`docs/lectures/week-01-practice-01.md:54`).
- TODO(team): Scrum Master Toleubek Yerassyl records the retrospective and agreed actions.
- TODO(team): copy tabs 13–16 to the shared Google Sheet and submit the hand-in through the
  lecturer's confirmed channel. Neither action was performed.

The syllabus specifies seven sprint hand-ins worth 25% and a week-8 midterm
(`docs/syllabus.md:36` and `docs/syllabus.md:39`). It does not verify this sprint's exact date.
