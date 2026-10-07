# Live registration canvas

Implementation specification for the signed-in assistant workspace. This extends the existing
section readability flow; it is a product surface under `docs/design-system.md`. Jira is unavailable
in this session; this document makes no claim about issue status or acceptance on the board.

## 1. User goal

I want to choose real SDU course sections, compare their teachers and meeting times, understand
problems with my choices, and keep a draft I can use when registering manually.

## 2. Primary action and flow

The workspace primary action is **Check draft**. Browsing, editing preferences, building
alternatives, and removing choices are secondary actions. In an alternative's focused preview,
**Apply variant** replaces Check draft as the primary action until that preview is closed.

1. Sign in, restore the current chat and its saved draft, and load the student's catalog. Never
   populate a live account from prototype fixtures or silently import a registered timetable.
2. Ask for a course or its sections. `AssistantSections` groups returned sections by course and
   meeting kind. Each row shows section code, instructor, every day/time/room, and reported seats.
   Rows with missing details name those gaps. Include **Add to draft**, or **Selected** for an
   existing selection. If the same course and component group already has a selection, use
   **Replace [section code]** so the effect is explicit before clicking.
3. Adding or replacing submits section identities to the backend. The returned draft is the sole
   displayed state in chat and canvas. Never trust arbitrary teacher/time/seat fields from a client
   mutation. Save the choice, then show backend conflicts, missing groups, and unknown checks.
   A known conflict may remain in a draft for comparison, with both sections visibly marked.
4. **Check draft** checks the current saved version with deterministic services. Show separate
   results for timetable conflicts, component completeness, eligibility, and data
   availability. A result saying no timetable conflict is not registration approval.
5. **Build alternatives** uses the selected course codes and visible preferences. Support the
   backend's preferred free days, required free days, earliest start, latest end, and preferred
   instructors. Label soft preferences as preferences and hard free days as requirements. Do not
   present earliest/latest as hard constraints if the domain treats them as scoring signals.
   Show returned variants with teacher/time comparison and structured scoring reasons. Building
   and previewing do not mutate the saved draft. Explicit **Apply variant** saves the selected
   backend variant and reruns checks. Keep the old draft if build or apply fails.
6. The canvas offers **Replace section** (opens that course's alternatives in chat), **Remove
   section**, and **Remove course**. Removal operates on one section identity or all sections of
   that course, respectively; repeated meeting cards never duplicate removals. Recheck after edits.
7. **Send to assistant** below the draft comment posts that text as an actual chat message with
   the current draft context. A request such as “free Friday” shows an editable extracted
   preference; the user can build alternatives and must apply a chosen variant. Never change the
   timetable just because a note was submitted. Keep text on send failure, and clear after the
   successful response is accepted into the active chat.
8. Persist each draft and its preferences per account and chat. Reload restores it; switching chats
   restores that chat's draft; another account never sees it. Display **Saving…**, **Saved**, or
   **Not saved — Retry**. State **BYTAN draft — register manually in SDU** throughout. No automatic
   portal submission or misleading “registered” completion state exists.

## 3. Information hierarchy and contract needs

Read first: course and section identities, meeting kind and instructor. Second: every actual
meeting time and room. Third: reported seats with snapshot timestamp and draft check results.
Preferences and notes follow the timetable. Internal tool names, bearer tokens, and raw upstream
payloads are never product UI.

Canvas summary contains distinct selected section count, distinct course count, and meeting count
(not fabricated class periods). Count credits only from known catalog data and count each course
once; otherwise label the total unavailable. Keep sections without slots in an **Time not
announced** list, with remove/replace actions. They do not vanish from the draft or qualify for a
complete conflict check. Multiple slots produce multiple meeting cards referencing one section.

Agenda and grid use `TimeSlotRead.weekday/start/end/room` exactly. Support all returned weekdays,
including Sunday; sort by actual time. Grid geometry may convert times to minutes for placement,
but cannot round them into prototype 08:30/50-minute periods. Backend-reported conflicts use a
readable agenda instead of compressed grid lanes; conflict pairs supply labels and emphasis.

Each course shows its selected lecture/practice/lab groups where the backend knows requirements.
Show **Missing practice section**, for example, only from returned group requirements. If group
requirements or permitted lecture/practice/lab pairings are unknown, show **Section combination
requirements not verified**. Never infer pairing or completeness just from section code suffixes.

Existing section and timetable contracts provide most display fields; the backend must add or
confirm the following before frontend implementation:

- An authenticated, account-owned draft associated with a durable chat identity: chosen section
  identities, preferences, source, save version and updated time. Selected details are resolved by
  backend adapters, not trusted client snapshots. Draft write/read scope must reject other users.
- A draft read/update contract that returns normalized sections, unavailable selections, and
  checks. Use revision checks or an equivalent mechanism so stale tabs do not silently overwrite
  newer edits. Newly requested section identities must be validated before saving.
- Structured check availability and explanations, affected section identities, missing data, and
  known component requirements. When prerequisite or component rules are unknown, show one
  compact note naming the unverified rules. Do not repeat unknown eligibility for every course
  or add a generic incomplete-check warning. Keep confirmed blockers and missing meeting/seat
  data visible. Credit limits do not affect validation and have no warnings.
- Build/preview results containing normalized sections, returned scoring reasons and search
  completeness. Distinguish no feasible variant from unfinished/limited search. Do not treat
  unknown seat capacity as a confirmed open section.
- Chat support for current draft context, intent to check/build, and structured extracted
  preferences. The model extracts intent; deterministic services perform checks and construction.
  Notes use the same authenticated assistant send/stream path as the main composer.

Cached records retain their reported acquisition time; include **Section snapshot received [time]**
and **Reported seats may have changed**. The configured cache can be up to three hours and upstream
data can also be cached. Never describe the timestamp as proof of a fresh portal fetch. If a saved
section disappears or cannot be resolved, retain its identity in an **Unavailable selection** row
and allow removal/replacement; do not call a partial draft conflict-free.

## 4. States

| State | Display and copy | Next action |
|---|---|---|
| Default | Saved sections, visible save status, snapshot times, and separate known/unknown check results. | Check draft; edit a section or build alternatives. |
| Loading | Matching section/agenda skeleton on initial restore. Existing draft stays visible during checks/build/save with “Checking draft…” or “Building alternatives…”. Streaming status is announced. | Browse existing results while work proceeds; avoid duplicate submission. |
| Empty | “No sections selected yet. Ask for a course and add a section to start your draft.” | Choose sections focuses chat composer. No sample data in a live account. |
| Error | “Could not load your draft. Retry.”, “Could not check this draft. Your choices are saved.”, or “Your last change was not saved. Retry.” depending on operation. Provider error retains choices and submitted note text. | Retry the failed operation. Auth expiry uses the existing session handling and sign-in action. |
| Disabled | Check/build disabled on an empty draft with “Add a course section first.” Apply disabled while saving with “Saving this variant…”. Unresolved/missing-detail section rows explain why selection is unavailable. | Add or resolve sections; wait for save. Unknown academics alone do not disable draft editing. |
| Validation | Field-specific time/day/course errors; failed backend selection validation next to the affected row. Explain known conflicts with both codes and the exact overlap. Missing groups and unknown data use distinct informational/warning rows. | Edit the offending field, replace/remove sections, or review unavailable checks. |
| Mobile | Single active pane and stacked section rows, as specified below. | Switch between chat and draft without losing pending input or focus. |
| Desktop | Chat and draft comparison in split view, as specified below. | Compare alternatives with the saved timetable. |

Reported full seats are clearly marked **Reported full**. A manual draft may preserve them, but
construction must follow the backend's availability policy and must not promise registration.
No-results copy lists returned unavailable courses/blocking pairs; limited searches say
**Search limit reached; more alternatives may exist** instead of claiming impossibility.

## 5. Mobile behaviour

At 360px, chat/draft use the existing pane switch. Keep an accessible draft-count button in chat.
Section rows stack instructor, all slots, seats, and the action; controls have 44px touch targets.
Agenda is the default and always available. Preferences stack vertically. Variant summaries are
stacked choices, not a horizontally scrolling comparison table. Hide the grid unless the panel
can hold readable columns; no forced timetable horizontal scrolling. Applying a variant switches
to the draft with a clear confirmation. A failed operation keeps the user at its retry control.

## 6. Desktop behaviour

Preserve the existing resizable chat/canvas split and expanded canvas option. Chat provides course
options; the right pane provides the saved draft and check summaries, making changes comparable.
Agenda remains visible at all sizes. Show optional weekly grid when the canvas is wide enough
(existing 42rem container breakpoint is a starting point); do not compress overlapping meetings
into illegible cells. Variant preview identifies what replaces the current selection before apply.

## 7. Component mapping

| Element | Reuse / necessary extension |
|---|---|
| Course/section answer | `AssistantSections`, `SectionRow`, `Badge`; add selected/add/replace state and action. |
| Canvas shell | `ScheduleCanvas`; replace prototype data and comments with durable draft, checks, save status, and note submission. |
| Timetable | `LiveMeetings`, `LiveWeekCalendar`; actual meeting times, with an agenda fallback for conflicts. |
| Async restore | `Skeleton`, matching eventual rows and summary. |
| Check/save notices | `Alert`, `Badge`; informational unknown checks, explicit conflict descriptions. |
| Actions | Existing `Button`; existing pane header controls remain keyboard accessible. |
| Preferences | `FormField`, `Label`, `Input`, `Select`; weekday controls use native checkbox semantics. |
| Variant preview | Small feature composite in schedule/assistant, justified by selection comparison and explicit apply, using existing rows/buttons. |
| Comment | Existing canvas textarea plus `Button` “Send to assistant”, wired to the assistant hook. |

Use existing semantic tokens and product motion only. A new primitive, gradient, or decorative
animation is unnecessary. Keep prototype fixtures limited to explicitly identified demo mode.

## 8. Accessibility notes and acceptance checks

Focus order follows chat, grounded result actions, pane switch, canvas summary/check action,
selected-section actions, preferences, and note send. Inputs have labels and linked inline errors.
On manual pane open, focus its heading; restoring state on load does not steal focus. After
removal, move focus to the next section's action or empty-state action. Async results use a polite
live region: “Section CSS410-03N added to draft”, “Draft saved”, “Draft checked: one timetable
conflict; prerequisites not verified”, or “Three alternatives ready”. Errors use
the existing alert pattern. Conflicts use icon + words + semantic colour and border treatment;
the text names both affected sections. Agenda provides full equivalents for grid data. Respect
reduced motion and existing visible focus rings; never use raw assistant HTML.

Acceptance checks:

1. For a live account, ask for a real course, select a section, and see its returned instructor,
   every time/room, seats and timestamp in both answer and draft; no synthetic fallback appears.
2. Add/replace/remove sections and courses; repeated meeting cards act on one section. The selected
   indicator and canvas stay synchronized with the backend-returned draft. Reload preserves it.
3. Switch chats and accounts: each has its own persisted draft, preferences and context; unauthorized
   draft reads/writes are rejected. Late responses from a prior chat never update the active chat.
4. Include an arbitrary-time, multi-slot and Sunday section: agenda/grid show the exact supplied
   times, not rounded sample periods. A missing-time or vanished selection remains visible.
5. Check a conflicting draft: both meetings remain readable and the backend-provided pair and
   overlap are visible. Unknown prerequisites/credit rules and incomplete data never become green
   registration approval.
6. Build using visible hard/soft preferences: returned variants show backend reasons and search
   limitations. Preview never edits the saved draft; Apply variant does, and failed apply keeps it.
7. Submit a canvas note: it appears as an actual chat message using current saved draft context,
   can produce editable preferences/check/build output, and cannot silently apply a variant.
8. Exercise load/send/save/check failures, session expiry and concurrent edit rejection: copy tells
   what failed, offers a specific retry, and preserves the last saved choices and unsent input.
9. At 360px and desktop, complete the flow by keyboard, read all meetings as a list, hear concise
   async updates, and identify conflicts with colour disabled. Test reduced motion.
10. Finish with a saved BYTAN draft and explicit manual-registration wording; no request submits a
    registration to the SDU portal.

## Implementation and verification boundaries

Saved plans use the account-owned `/api/v1/assistant/drafts` API. PATCH and build requests carry
its revision; concurrent stale edits receive 409 and must reload. Migration `f6c8e0a2b4d7` adds
persisted selections, preferences and notes. A draft ID is the durable conversation identity;
chat turns are currently retained only while the page is open, as the canvas explicitly states.

The assistant sends current selected course/section IDs and preferences through the existing SSE
endpoint. Explicit scheduling phrases in English, Russian and Kazakh can produce preference
proposals. This is bounded parsing, not unrestricted conversational memory; use the visible
preference controls for values the assistant does not recognize.

Live construction is conditional: the current engine chooses one section per offered kind.
`section_combinations_verified=false` and `construction_assumption` disclose that SDU requirements
and permitted pairings are unknown. An empty search under that assumption does not establish
that registration is impossible. Apply saves a proposal for further review; it never approves
registration.

Local browser verification used a separate SQLite database and synthetic normalized data with an
SDU-mode test account. Section selection, build preview, explicit apply, reload and a contextual
Russian note were exercised. This verifies interface/API integration; real SDU data and production
deployment require their separate environment checks. DOM tests cover arbitrary times and Sunday,
but the current backend source enum supports Monday through Saturday only.
