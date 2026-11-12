# Sprint 4 report — what was planned and what was built

**Intelligent Course Registration Assistant — INF 451 course project, topic #2, team BYTAN**

Written 2026-10-28 against `main` at `789ab85`, updated the same day after PR
[#103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103) merged (`main` at `1def4f3`), with the
open follow-up PR [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105). Sources: GitHub
(`gh`), the repository, the local workbook `docs/BYTAN_user_stories.xlsx`, and the application run
locally on the synthetic fixture. Live Jira and the shared Google Sheet were **not** read: the
Atlassian connector had no access to `bytan.atlassian.net`.

## 1. Plan

Sprint 4, theme **Timetable conflicts** (`sprints` tab), deadline 30.10.26 in the sheet, not
verified against the lecturer's grading sheet. Sprint goal: a student sees timetable clashes in a
selection, gets a replacement section when a clash is found, keeps timetable preferences, and has
the candidate pool ready for ranking.

| # | Story | Jira | Est. | Class | Owner (sheet) | EPIC (inferred) |
| --- | --- | --- | --- | --- | --- | --- |
| 13 | Timetable conflict detection | [BYTAN-24](https://bytan.atlassian.net/browse/BYTAN-24) | 8 / 13 | HC&HV | Alpamys Naukan | E2 Schedule conflict detection (BYTAN-6) |
| 14 | Recommendation candidates | [BYTAN-25](https://bytan.atlassian.net/browse/BYTAN-25) | 5 / 13 | HC&HV | Bakdaulet Omirzak | E1 Course recommendation (BYTAN-5) |
| 15 | Suggest alternative sections | [BYTAN-26](https://bytan.atlassian.net/browse/BYTAN-26) | 5 / 13 | HC&HV | Bakdaulet Omirzak | E2 (BYTAN-6) |
| 16 | Preference profile | [BYTAN-27](https://bytan.atlassian.net/browse/BYTAN-27) | 3 / 13 | LC&HV | Nurdaulet Berdikul | E2 (BYTAN-6) |

Total **21 points** (8 + 5 + 5 + 3, `sprints!I8`). The EPIC column is inferred from the EPIC
descriptions in `docs/project-brief.md:52-53`; the sheet has no EPIC column and Jira parent links
were not read.

## 2. What was built, story by story

### #13 Timetable conflict detection — on `main`

[PR #42](https://github.com/DEFTileu/BYTAN-INF-451/pull/42), `0733f8d`, merged 2026-09-30. The
engine (`backend/app/domain/timetable/conflicts.py`) reports every overlapping pair of selected
sections with the slots that overlap; an end time is exclusive, so back-to-back classes are not a
clash. PR #42 closed two gaps found against the story: a repeated section no longer conflicts with
itself, and when a course's only lecture clashes with its only practice the blocking pair is now
named. [PR #97](https://github.com/DEFTileu/BYTAN-INF-451/pull/97) (2026-10-25) later made the
builder report incomplete data instead of claiming no timetable exists.

Example (`POST /api/v1/timetable/conflicts`, `["INF271-01N","INF451-01N"]`):
`"INF271-01N (monday 09:00–10:50) overlaps INF451-01N (monday 09:00–10:50)"`. In the app the
conflict appears in the chat reply and under the schedule canvas (screenshots 01–02 below).

### #14 Recommendation candidates — on `main`

[PR #44](https://github.com/DEFTileu/BYTAN-INF-451/pull/44), `6cc8c32`, merged 2026-09-30.
`build_candidate_pool` (`backend/app/domain/recommendations/candidates.py`) keeps courses offered
this term that the student may take, marks retakes and study-plan courses, and excludes everything
else with a reason. Co-requisite chains are resolved to a fixpoint. Ranking (`scoring.py`) and the
assistant's tools consume the pool; [PR #91](https://github.com/DEFTileu/BYTAN-INF-451/pull/91)
aligned unlock explanations with real prerequisites. The pool has no screen of its own; it is a
data capability, shown through the recommendations API.

![Recommendations API](screenshots/s4-06-recommendations-api.jpg)

*Screenshot 06.* `GET /api/v1/recommendations` on the fixture student: INF271 first (score 22,
"in your study plan", "you need to retake it"). The full response (checked with the test client, see
`demo.md` step 5) lists INF271, INF351, INF372, MAT271 and INF361; INF451 is absent because its
prerequisite INF351 is not passed, so the pool excludes it before ranking.

### #15 Suggest alternative sections — on `main`

[PR #103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103), `1def4f3`, merged 2026-10-28 by
`DEFTileu` 9 minutes after it was opened, with no GitHub review recorded. For
every selected section in a conflict, BYTAN lists sections of the same course and kind that have
meeting times, a free seat, avoid required free days and overlap nothing else selected. Sections
whose times or seats are unknown are listed as unconfirmed, never offered. The result is in the
conflicts API, the draft validation, the assistant chat reply and the assistant's model context.

![Chat and canvas](screenshots/s4-01-conflict-chat-and-canvas.jpg)

*Screenshot 01.* "Проверить сохранённое расписание" in chat: the reply names the INF271-01N /
INF451-01N clash and offers INF271-02N (Tuesday 14:00–15:50, 48 seats free); for INF451-01N no
other lecture fits. The canvas on the right shows the same (canvas part: PR #105, see below).

![Canvas expanded](screenshots/s4-02-conflict-alternatives-canvas.jpg)

*Screenshot 02.* Expanded canvas: both Monday 09:00 lectures overlap in the calendar; "Timetable
conflicts" and "Alternative sections" are listed under it.

**Found while taking these screenshots.** #103 put the canvas copy of the alternatives into
`DraftChecks`, a component no page renders (it left the page in #88), so on `main` they show in the
chat reply but not on the canvas. #103 had already merged when this was found. The fix renders them
in `LiveCanvasBody` and adds a test; it is in the open PR [#105](https://github.com/DEFTileu/BYTAN-INF-451/pull/105) (independent review: approve).
Screenshots 01–02 were taken with that fix applied.

### #16 Preference profile — on `main`, backend only

[PR #46](https://github.com/DEFTileu/BYTAN-INF-451/pull/46), `2b7e686`, merged 2026-09-30, and
[PR #98](https://github.com/DEFTileu/BYTAN-INF-451/pull/98), `789ab85`, 2026-10-25.
`GET/PUT /api/v1/account/preferences` store an earliest start, latest end, preferred free days,
preferred instructors and a maximum credit value per account; #98 made storage account-owned so
SDU accounts can save. The timetable builder uses the saved profile unless the request carries its
own preferences.

No screen calls `/account/preferences`. In the UI, preferences are chosen through the assistant's
guided question when a timetable is built; they shape that build, are kept only in the chat's
conversation state, and are saved neither to the draft nor to the account profile (checked on the local run: draft preferences empty and
`/account/preferences` null after the build). A `DraftPreferences` panel component exists (PR #76)
but no page renders it. Whether this satisfies #16 is a Product Owner decision.

![Preferences](screenshots/s4-03-preferences-question.jpg)

*Screenshot 03.* After choosing four courses, the assistant asks for preferences; "after 10:00" and
"free Friday" are ticked.

![Variants](screenshots/s4-04-timetable-variants-by-preference.jpg)

*Screenshot 04.* Three conflict-free variants. The notes under each say which preference was met:
"nothing starts before 10:00", "2 class(es) on friday" — free Friday is a soft preference and could
not be met with these courses.

![Variant canvas](screenshots/s4-05-timetable-variant-canvas.jpg)

*Screenshot 05.* Variant 1 on the expanded canvas.

## 3. Status against plan

| Story | Points | On `main` | Course QA | PO acceptance |
| --- | --- | --- | --- | --- |
| #13 | 8 | Yes (#42) | Not executed | Not recorded |
| #14 | 5 | Yes (#44) | Not executed | Not recorded |
| #15 | 5 | Yes (#103); canvas display in open #105 | Not executed | Not recorded |
| #16 | 3 | Backend yes (#46, #98); no account screen | Not executed | Not recorded |

All 21 planned points have their code on `main`; #105 is a UI follow-up for #15. No story is Done in the
Definition-of-Done sense: course QA, Product Owner acceptance and Jira closure are open for all
four. The code for #13, #14 and #16 was merged on 2026-09-30, before Sprint 4 started.

## 4. What was added in Sprint 4

| Added | Where |
| --- | --- |
| Alternative sections for conflicts (#15) | PR #103: `domain/timetable/alternatives.py`, `alternatives` in `POST /timetable/conflicts`, `conflict_alternatives` in draft validation, assistant tool output, `ConflictAlternatives` in the chat reply, 10 domain tests, API/service tests, 5 AI evals |
| Alternatives on the schedule canvas (#15 follow-up) | PR #105, open |
| Recommendation explanations match real prerequisites | PR #91 (#14 follow-up) |
| Incomplete timetable data reported, not "impossible" | PR #97 (#13 follow-up) |
| Preferences keyed by account, so SDU accounts can save | PR #98 (#16 follow-up) |
| Story/QA tabs 13–16 with derived Given/When/Then | `docs/BYTAN_user_stories.xlsx` (local copy) |
| Sprint 4 package | `weeks/sprint-04/` (PR #104) |

Eight more PRs were merged on 2026-10-25 without a Jira key and outside the four stories: catalog
pagination (#94), targeted section loading (#96), a gate on the paid assistant model (#95, which
includes #100), stream diagnostics (#93), session revocation on logout (#99), seat-data freshness
and refresh (#101), CI change-detection gates (#92) and a locked backend dependency set with a
PostgreSQL CI job (#102). They are not Sprint 4 story points.

## 5. Sheet, Jira and GitHub comparison

| Source | What it says | Gap |
| --- | --- | --- |
| User-story sheet (local copy) | Four stories, 21 points, iteration 4, deadline 30.10.26. QA column said "to do: create the QA tab". | Tabs 13–16 now exist locally with derived scenarios; the shared sheet is not updated. |
| Jira | Last read 2026-09-27: all four `К выполнению`. | Not readable now. Statuses after the 2026-09-30 merges are unknown. |
| GitHub | #42, #44, #46 merged 2026-09-30 by `DEFTileu`; #103 by `Alpam-tech`, merged 2026-10-28 by `DEFTileu`; #105 open. No GitHub reviews recorded. CI green on #42 and #44; workflows disabled since 2026-10-06. | Authors differ from sheet owners; no CI on #46's final head, #91, #97, #98 or #103; Vercel blocks `Alpam-tech`. |

## 6. How the screenshots were produced

The PR #103 code (`5c4203e`, identical to `main` at `1def4f3`) plus the #105 canvas fix was checked
out in a scratch worktree and run locally on the committed synthetic fixture, with no SDU credentials: backend `uvicorn` on port
8001 with a throwaway SQLite database, Vite on port 5174, the fake LLM provider. A test account was
created for the purpose. The conflict draft (INF271-01N, INF271-01P, INF451-01N, INF451-01P) was
saved through the drafts API; everything else was clicked through the UI. Screenshots were taken
with headless Chrome at 1440×900, light theme. No project file was changed to run them.

## 7. Risks and open items

- #105 is not merged; until then alternatives show in the chat reply but not on the canvas.
- CI is disabled; one backend test fails on `main` (`test_auth.py` logout, from PR #99).
- #16 has no account-level preference screen, and chat preferences are not saved to the account
  profile.
- Product decisions listed in `implementation-and-qa.md` need the Product Owner.
- Course QA (US13–US16), Product Owner acceptance, retrospective and the lecturer hand-in remain.
