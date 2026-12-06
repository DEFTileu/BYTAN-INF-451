# Sprint 7 — implementation and QA evidence

## What this sprint verifies

Sprint 7 adds no product code. It verifies the integrated planner that closed Sprint 6:

| PR / commit | Change (merged 26.11, Sprint 6) |
|---|---|
| #152 (`ba5a4fc`) | Planner v2 redesign ported from the approved frames, plus the timetable saved as an image |
| `99eae95` (inside #152) | Phone fix: opening a sheet (Done → warnings) no longer scrolls the plan pane up and leaves a gap |

**#152, plan pane:**

- compact course rows with a colour dot;
- credit bar to 41 with the guide tick;
- electives in place;
- pinned Done bar and warnings sheet;
- checklist with low-seat sections first;
- course facts over the pane.

**#152, chat:**

- rules trace;
- question card;
- change chips.

**#152, export:**

- phone 4:5 and wide 16:9 PNG;
- times, sections and rooms;
- no student data.

## Verification

Run on the merged head `ba5a4fc` and its PR branch, 2026-11-26.

| Check | Result |
|---|---|
| Frontend unit and component tests | `Test Files  37 passed (37)` / `Tests  414 passed (414)` |
| TypeScript | `tsc -b --noEmit`: no errors |
| ESLint | 0 errors, 5 warnings that existed before |
| Server tests | `1350 passed, 35 skipped` (skips are the live-model evals) |
| Independent code review | Required findings fixed before merge; the last fix (Shift+Tab focus) landed with a test that fails without it |
| Production deploy | Railway deployment `SUCCESS` at 09:37 (UTC+5); Vercel status `success` |
| Production health | `GET https://api-bytan.javazhan.tech/health` → 200, six checks in two minutes |
| Production frontend | The served bundle contains the new “Save the timetable as an image” sheet |
| Manual, local | Brief; elective chosen with the question card; change chips; export sheet; PNG rendered as a table with times, sections and the logo |
| Manual, phone width | 375 × 812 emulation: the plan wrapper no longer scrolls after Done |

**Not verified:**

- an authenticated production endpoint with a real SDU account;
- a real phone against production;
- Share and Copy on a device (covered only by tests with mocked browser APIs).

## Known defects and limitations

1. **Slow first load.**
   - `/api/terms` loads the whole curriculum with every section from SDU before it answers.
   - After the cache expires, the first open waited about a minute on production (Railway logs,
     2026-11-26 09:11–09:12).
   - Meanwhile the chat composer stays disabled on “Loading the semester…”. The plan pane shows
     an error with Retry if SDU fails, but the chat has no retry of its own.
2. **Removed required courses** move to a separate “Removed” group. If all are removed, the
   Required group disappears. Showing them in place as unselected rows is proposed, not built.
3. **Elective options in chat** have no fit tag: the API sends that fact only inside the row text.
4. **Section label on the image** comes from the section ID (for example `03N`), not `L-01`.
5. **Credit limit 41** is display-only; the server does not enforce it.
6. **Courses without sections.** Some courses have no sections on the SDU platform, so they
   cannot enter a timetable.
7. **Kazakh fixed phrases** need a native speaker review (`server/README.md`).
8. **Stories #23 Advisor review and #25 Admin** were not built.
9. **Stale documents:**
   - `HANDOFF.md` test counts;
   - `docs/architecture.md`;
   - `docs/design-system.md` palette;
   - `docs/production-readiness.md` (it describes the old `backend/`).

## Acceptance record

| Story | Acceptance |
|---|---|
| #24 End-to-end registration | TODO(PO) |
| #25 Admin: catalog and registration window | TODO(PO): not built |
| #26 Final documentation and demo | TODO(PO) |
