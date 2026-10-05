# Registration planner

## User goal and primary action

Choose offered courses, check the academic rules, and compare actual conflict-free section
combinations. The primary action is **Check and build timetable**. BYTAN never submits a
registration. No chat, model call, canned question, fabricated section or saved chat history appears.

## Information hierarchy

1. Existing workspace navigation and account/profile controls; title **Registration planner**.
2. Source notice: **Synthetic fixture data**, **Saved BYTAN profile · fixture catalog**, or
   **SDU Platform data** from `/registration/context`. Display each server-reported data gap.
3. Searchable, paginated `/courses` catalog: course code/title, credits, offered section types,
   section number, instructor, remaining seats, all meeting days/times/rooms. Select courses with
   checkboxes; selection is explicit and remains visible across catalog pages.
4. Selection summary and the primary action. Academic checks and timetable feasibility are
   independent results: unknown policy data must not prevent inspecting feasible timetables.
5. `/eligibility/check` results render backend verdicts/reasons, including **Needs data**. A
   timetable result never implies permission to register. `/timetable/build` variants are radio
   options showing the backend's score and preference reasons. Selecting a variant displays its
   exact sections on the existing responsive calendar/agenda. No manual section pins are offered:
   the current builder contract selects section combinations from chosen courses.

## States

- Default: empty selection; catalog available; **Choose at least one course to check and build**.
- Loading: source/catalog skeletons; during checks, inline busy status and disabled submit. Keep
  selected courses editable; changing selection clears results and cancels/ignores old requests.
- Empty: no offered courses or no search results explains the cause; clear search/reload action.
  Empty calendar: **Build a timetable to see the returned sections here**.
- Error: context/catalog retry where retry helps. Academic and timetable request failures are
  independent, show the API message and their own retry action. Session rejection follows the
  existing login recovery; no fixture fallback for SDU failures.
- Disabled: submit when selection empty, context/catalog unavailable, or request running; nearby
  text explains why. Courses with no sections remain inspectable; academic verdicts are not inferred.
- Validation: duplicate courses cannot be selected; server validation messages shown inline. A
  proven no-solution response shows unavailable courses/blocking-pair explanations. A bounded
  search with `search_limit_reached=true` says **Search limit reached**, never **No timetable exists**.
- Source gaps: warning with server messages. Unknown credits/prerequisites say **Academic checks
  need data**; feasible calendar says **Timetable feasible; academic rules must also be checked**.

## Mobile and desktop

At 360px, workspace navigation is a drawer; account/profile and logout remain reachable. The
planner and schedule switch panes with labelled controls, focus moves to the receiving heading.
Selection survives pane switches and resizing. Agenda lists every meeting with its exact time.
Desktop retains sidebar, resizable planner and schedule panes, expansion/collapse. Calendar events
are positioned by returned minutes (including non-hour boundaries), with one event per meeting;
unknown weekday values remain visible in a textual agenda. Calendar never rounds times to SDU
50-minute slots. Room, section type/number and instructor remain available in agenda/details.

## Component mapping

Reuse `AccountMenu`, profile dialog host, `BrandMark`, `ResizeHandle`, `Button`, `Input`, `Alert`,
`Skeleton`, `EligibilityBadge`, `ReasonList`, `ScheduleCanvas`, `WeekCalendar`, `DayAgenda`,
`EventBlock`. Add a registration query/state hook and small catalog/results feature components:
no existing component combines batched academic checks with timetable search. Adapt the schedule
view model to exact start/end strings and meeting identity; retain presentation-only time math.

## Accessibility and state ownership

One h1, real labels/fieldset legends, minimum 44px selection controls, keyboard radios for variants,
icon plus text for warnings, live announcements for settled results. Calendar is also a labelled
day list, readable without colour or layout. Reduced motion is preserved. Planner state is scoped
to the authenticated principal; logout/account changes clear selections/results. Queries include
the account key and consume abort signals. Selection changes, reset and refreshed context discard
stale responses, so an older course list cannot overwrite a newer plan.
