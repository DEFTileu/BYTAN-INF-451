# Next sprint — proposed preparation

The user-story sheet assigns the stories below to iteration 5, deadline 13.11.26 (main tab,
rows 21–24; sprint tab theme "Recommendations + timetable builder"). Live Jira could not be read
for this package, so their Jira status is unknown. These are existing backlog items, not new
stories or a promise that the Product Owner has accepted this order.

| Story | Jira | Estimate | Class | Responsible person | Dependency |
| --- | --- | --- | --- | --- | --- |
| #17 Recommendation ranking | BYTAN-28 (named in PR #44) | 8 / 13 | HC&HV | Bakdaulet Omirzak | Story 14 |
| #18 Timetable builder | TODO(team): confirm key | 8 / 13 | HC&HV | Alpamys Naukan | Stories 13 and 16 |
| #19 Chatbot skeleton and intents | TODO(team): confirm key | 5 / 13 | LC&HV | Tileuzhan Sairanbek | Story 4 |
| #20 Explain a recommendation | TODO(team): confirm key | 3 / 13 | LC&HV | Bakdaulet Omirzak | Story 17 |

Total planned estimate: **24 points** (`sprints!I9`).

## Code that already exists on `main`

As in Sprint 4, much of this scope is already implemented, from earlier stories and the
assistant work (BYTAN-32):

- **#17:** `backend/app/domain/recommendations/scoring.py` ranks the candidate pool from #14 with
  weighted signals; `GET /api/v1/recommendations` returns scores and reasons.
- **#18:** `backend/app/domain/timetable/solver.py` builds complete conflict-free timetables, one
  section per offered kind, ranked by preferences, and names blocking pairs;
  `POST /api/v1/timetable/build` and the draft "build" flow expose it.
- **#19:** the assistant (`backend/app/ai/`) has intents, tools, persisted chats and a guided flow.
- **#20:** each recommendation carries `reasons` and per-signal contributions.

What each story still needs has **not** been analysed. Do not mark any of them done because code
exists: run a gap analysis of each story against its acceptance criteria (as #42 did for #13),
then implement only the gaps.

## Proposed sequence

1. Merge #103 and close Sprint 4 in Jira first, so #18 builds on the final conflict contract.
2. Gap-analyse #17 and #18 in parallel; they touch different domain packages.
3. #20 after #17, because the explanation depends on the final ranking signals.
4. #19 can run independently.
5. Re-enable CI before Sprint 5 merges (all workflows are `disabled_manually`).

TODO(team): PO confirms priorities and the open Sprint 4 decisions; developers confirm estimates
and capacity; SM validates dependencies, assignees, Jira keys and the lecturer date; the rotating
QA owner creates story/QA tabs 17–20 at Sprint 5 planning. Account for the week-8 midterm
(`docs/syllabus.md:39`); its date is not verified here.
