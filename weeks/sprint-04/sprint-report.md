# Sprint 4 report — Timetable conflicts

Team BYTAN · INF 451 · topic #2 · prepared 2026-10-28 against `main` `789ab85` and PR #103.

## 1. Plan

| Story | Points | Owner (sheet) | Planned outcome |
| --- | --- | --- | --- |
| #13 Timetable conflict detection | 8 | Alpamys Naukan | Overlapping sections in a selection are flagged |
| #14 Recommendation candidates | 5 | Bakdaulet Omirzak | The pool of takeable courses is built before ranking |
| #15 Suggest alternative sections | 5 | Bakdaulet Omirzak | A replacement section is offered when a conflict is found |
| #16 Preference profile | 3 | Nurdaulet Berdikul | The student's preferences shape the timetable |
| **Total** | **21** | | Deadline in the sheet: 30.10.26 (not verified with the lecturer) |

## 2. What was built

**#13 — conflict detection.** The engine (`domain/timetable/conflicts.py`) reports every
overlapping pair with the slots that overlap; an end time is exclusive, so back-to-back classes
are not a clash. PR #42 fixed two gaps found against the story: a repeated section no longer
conflicts with itself, and when a course's only lecture clashes with its only practice the
blocking pair is now named. PR #97 later made the builder report incomplete data instead of
claiming no timetable exists.

**#14 — candidate pool.** `build_candidate_pool` (`domain/recommendations/candidates.py`) keeps
courses offered this term that the student may take, marks retakes and study-plan courses, and
excludes everything else with a reason. Co-requisite chains are resolved to a fixpoint. Ranking
and the assistant both consume the pool; PR #91 aligned unlock explanations with real
prerequisites.

**#15 — alternative sections (PR #103, open).** For every selected section in a conflict, BYTAN
lists sections of the same course and kind that have meeting times, a free seat, avoid required
free days and overlap nothing else selected. Sections whose times or seats are unknown are listed
as unconfirmed, never offered. The result appears in the conflicts API, the draft checks, the
assistant chat and the assistant's model context.

**#16 — preference profile.** `GET/PUT /api/v1/account/preferences` store an earliest start,
latest end, preferred free days, preferred instructors and a maximum credit value per account
(PR #46; PR #98 made storage account-owned so SDU accounts can save). The timetable builder uses the saved profile unless the request carries its
own preferences. The registration canvas edits preferences per draft; there is no account-level
preference screen.

## 3. Status against plan

| Story | Points | On `main` | Course QA | PO acceptance |
| --- | --- | --- | --- | --- |
| #13 | 8 | Yes (#42) | Not executed | Not recorded |
| #14 | 5 | Yes (#44) | Not executed | Not recorded |
| #15 | 5 | No — #103 awaiting review | Not executed | Not recorded |
| #16 | 3 | Backend yes (#46, #98); no account screen | Not executed | Not recorded |

16 of 21 planned points are on `main`; 21 of 21 once #103 merges. No story is Done in the
Definition-of-Done sense: course QA, Product Owner acceptance and Jira closure are open for all
four.

## 4. Work outside the four stories

Eleven further PRs were merged on 2026-10-25 (#91–#102, except #100, which merged into #95's
branch). They carry no Jira key. Three touch Sprint 4 stories — #91 (#14), #97 (#13), #98 (#16).
The rest harden the product: catalog pagination (#94) and targeted section loading (#96), a gate
on the paid assistant model (#95), stream diagnostics (#93), session revocation on logout (#99),
seat-data freshness and refresh (#101), CI change-detection gates (#92) and a locked backend
dependency set with a PostgreSQL CI job (#102). These are not Sprint 4 story points.

## 5. Sheet, Jira and GitHub comparison

| Source | What it says | Gap |
| --- | --- | --- |
| User-story sheet (local copy) | Four stories, 21 points, iteration 4, deadline 30.10.26. QA column said "to do: create the QA tab". | Tabs 13–16 now exist locally with derived scenarios; the shared sheet is not updated. |
| Jira | Last read 2026-09-27: all four `К выполнению`. | Not readable now. Statuses after the 2026-09-30 merges are unknown. |
| GitHub | #42, #44, #46 merged 2026-09-30 by `DEFTileu`; #103 open by `Alpam-tech`. No GitHub reviews recorded. CI green on #42 and #44; workflows disabled since 2026-10-06. | Authors differ from sheet owners; no CI on #46's final head, #91, #97, #98 or #103; Vercel blocks `Alpam-tech`. |

## 6. Risks and open items

- #103 is not merged; until then #15 can only be demonstrated from its branch.
- CI is disabled; one backend test fails on `main` (`test_auth.py` logout, from PR #99).
- Product decisions listed in `implementation-and-qa.md` need the Product Owner.
- Screenshots of the delivered behaviour have not been taken for this package. TODO(team): add
  them after the demo, as in Sprint 3.
