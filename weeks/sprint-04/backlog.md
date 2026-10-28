# Sprint 4 backlog snapshot

Snapshot taken **2026-10-28**. Story columns come from the local copy of the user-story sheet
(`docs/BYTAN_user_stories.xlsx`, main tab, stories #13–#16 on rows 17–20, iteration 4). The GitHub column comes from
`gh` and `git` against `main` at `789ab85`. Live Jira could not be read (the Atlassian connector
had no access to `bytan.atlassian.net`). The last Jira read is from 2026-09-27, when all four
stories were `К выполнению` (`../sprint-03/next-sprint.md`). Jira remains the execution tracker;
this file is a hand-in snapshot, not a board mirror. Refresh it immediately before hand-in.

| Story | Jira | Estimate | Class | Responsible person | Preconditions | Jira status | On `main` (2026-10-28) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| #13 Timetable conflict detection | [BYTAN-24](https://bytan.atlassian.net/browse/BYTAN-24) | 8 / 13 | HC&HV | Alpamys Naukan | Stories 4 and 6 | Not read (`К выполнению` at 2026-09-27) | Yes — PR #42 (`0733f8d`) |
| #14 Recommendation candidates | [BYTAN-25](https://bytan.atlassian.net/browse/BYTAN-25) | 5 / 13 | HC&HV | Bakdaulet Omirzak | Stories 7 and 10 | Not read (`К выполнению` at 2026-09-27) | Yes — PR #44 (`6cc8c32`) |
| #15 Suggest alternative sections | [BYTAN-26](https://bytan.atlassian.net/browse/BYTAN-26) | 5 / 13 | HC&HV | Bakdaulet Omirzak | Story 13 | Not read (`К выполнению` at 2026-09-27) | Yes — PR #103 (`1def4f3`, 2026-10-28); canvas display in open PR #105 |
| #16 Preference profile | [BYTAN-27](https://bytan.atlassian.net/browse/BYTAN-27) | 3 / 13 | LC&HV | Nurdaulet Berdikul | Story 4 | Not read (`К выполнению` at 2026-09-27) | Yes, backend — PR #46 (`2b7e686`), PR #98 (`789ab85`) |

The sheet gives 30.10.26 as the Sprint 4 deadline for all four stories. Lecturer date
verification is **TODO(team)**. The sprint total is **21** points (`sprints!I8`). Existing
HC/LC and HV/LV classifications are retained.

**Who implemented what.** The sheet's "Responsible person" is the planning owner. GitHub shows a
different author: #42, #44 and #46 were opened and merged by `DEFTileu`; #42's description says
it was "implemented from Tileuzhan's session by team agreement". #103 was opened by `Alpam-tech`.
Agents implementing work do not replace the human owners; confirm ownership in Jira.

## Workbook changes

The local workbook adds `User Story 13` / `US13QATest` through `User Story 16` / `US16QATest`,
copied from the layout of tabs 12. The main-tab title (column B) and QA (column K) cells of
stories #13–#16 (rows 17–20) now link to them. Each QA tab holds three derived scenarios — happy path, failure and
boundary — written from the story text and the behaviour verified in the PRs. They are proposed
execution scripts, not executed course QA or team-approved acceptance criteria. Execution result
and approval fields say TODO(team).

All 49 existing formulas are unchanged; the sprint tab still sums to 21 for Sprint 4. No other
cell changed. The shared Google Sheet was not edited.

## Dependencies and readiness notes

- #15 depends on #13. #13's conflict contract (`POST /timetable/conflicts`) was on `main` before
  #103 was branched; #103 adds an `alternatives` field to it without changing existing fields.
- #16's backend landed without a screen. In the UI, preferences are chosen through the assistant's guided question when a timetable is built (screenshot 03); they shape that build, are kept only in the chat's conversation state, and are saved neither to the draft nor to the account profile (checked 2026-10-28 on a local run). A `DraftPreferences` panel component exists (PR #76) but no page renders it. Whether that satisfies
  #16 is a Product Owner decision.
- #14's pool is consumed by ranking (`scoring.py`) and by the assistant's recommendation tool.
  Ranking itself is story #17, Sprint 5.
- None of #42, #44, #46 or #103 has a GitHub review recorded (#103 merged 9 minutes after it was
  opened). Independent agent review is
  recorded in each PR description.
- CI per PR (`gh pr checks`): #42 (head `f03fcc7`) and #44 (head `c346cc5`) passed every GitHub
  Actions job. #46 had green CI at `a1db13e`, but its final head `4665645` (merge-conflict
  resolution) reports no checks. #91, #97, #98 and #103 have no GitHub Actions result: all four
  repository workflows — `backend`, `frontend`, `Build & publish BYTAN images` and `Deploy BYTAN` —
  are `disabled_manually` and nothing has run since 2026-10-06 (read 2026-10-28). On those PRs the
  only external check is Vercel; on #103 it is blocked by team membership, not by the code.
