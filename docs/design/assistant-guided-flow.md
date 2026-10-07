# Guided registration assistant

Product surface. This specification extends the existing assistant workspace and saved draft;
it does not introduce a separate wizard. It uses the repository `design-system` skill and
`docs/design-system.md`. The direct owner request defines the scope; no Jira issue or board state
was inferred.

## 1. User goal

Help me choose courses and build a useful semester schedule from my own SDU data without needing
to know course codes or the assistant's commands first.

The flow is **greeting → registration context → goal → courses → preferences → timetable
preview → saved draft**. The assistant uses a structured question tool for decisions and the
existing canvas for schedule results. A freeform composer remains available throughout.

On a new conversation, fetch `get_student_context`; read normalized course choices through `get_study_courses` when needed before claiming
anything about the student. Show one greeting and the context summary, then one question. For
example, after a Russian message: “Привет! Помогу собрать расписание. Данные из SDU загружены:
{program}, {year}-й курс. С чего начнём?” Include only fields actually returned. The source label
must say SDU, saved BYTAN data, or sample data according to the server's context source. Do not
claim a successful SDU load before it completes.

The assistant's reply and question copy follow the latest user's Russian, Kazakh, or English
language. Course codes and source titles retain their canonical spelling. Initial greeting uses Russian as requested; subsequent turns follow the student’s language. Ordinary application labels may remain English.

## 2. Primary action

The current stage has one primary action:

| Stage | Primary action | Question/tool behaviour |
| --- | --- | --- |
| Goal | Continue | Single choice: build my schedule, choose courses, inspect a course, check my draft. Allow a custom request. |
| Courses | Continue | Multi choice of courses from the current normalized study plan. Show code and title. Allow custom codes or an exact course title; choices do not claim seat availability until sections are fetched. |
| Preferences | Build schedule | Multi choice: no preferences, prefer starting after 10:00, prefer finishing before 18:00, prefer a free Friday. Custom text is supported. Do not make “no preferences” combinable with other choices. |
| Preview | Apply variant | Existing timetable alternatives, including returned meeting times and ranking reasons. Applying a variant saves all its selected sections into this BYTAN draft. |
| Saved draft | Check draft | Existing canvas displays the saved result and exposes changing courses, preferences or sections as secondary actions. |

Skip the goal question when the student already states an intent: **“собери мне расп” means build
my schedule** and leads to the courses question, never an eligibility question. If the message
contains verified course codes and preferences, skip the corresponding answered stages. A course
inspection needs a course-selection question only when the course is missing; it does not run the
full schedule flow. A draft check with no selected sections returns to choosing courses.

Academic year and course selection are different concepts: use returned `student.year` and
`student.program` in the context summary; do not ask the student to type information already
available from SDU. Ask to supply or correct missing context only when it helps the requested goal.
Course selection asks which courses to include in the schedule, using the current normalized study plan. It does not imply that every listed course has sections or open seats.

`preferred_free_days` is soft; selecting “prefer a free Friday” must not silently create a hard
restriction. Custom “no classes on Friday” maps to `required_free_days`. Display the distinction
in the preference summary. Unsupported or ambiguous free text produces a focused follow-up,
retaining prior choices; it never disappears after submission.

Questions are server-issued structured data, not hardcoded fixture sections. Add a real question
tool whose output is an optional typed question on the assistant response. Minimum suggested
contract: stable `id`, `stage`, `question`, `mode`, `options` (`id`, `title`, optional `description`
and `disabled_reason`), `allow_other`, `optional`; submission includes the question ID,
selected option IDs and optional custom text. The server validates the IDs against the issued
question and current owned conversation. This contract does not exist in the baseline API and
must be defined in Pydantic before regenerating the client.

Persist the active stage, issued question and committed answers with the conversation. Store an
answer turn as the readable selection summary, never raw JSON or an internal bootstrap message.
One question remains active at a time. The **Change courses** and **Change preferences** actions reopen the corresponding stage with saved choices. **Back** from preferences returns to course selection. Earlier course/preference edits
invalidate older timetable previews and generate a new current preview. A stale question or
preview cannot mutate the draft. Conversation refresh resumes the pending question rather than
replaying the greeting or resetting to the goal. A new chat starts independently.

## 3. Information hierarchy

1. The assistant's short greeting/context summary and current task are read first.
2. One active `QuestionCard`, docked immediately above the composer, gives the next decision.
   Submitted questions become quiet answered records in the thread, with Change where supported.
3. The canvas shows course-selection progress, then concrete timetable alternatives, then the
   saved plan. Before meetings exist, show “Choose courses to build your schedule” and the selected
   course count; avoid a prominent empty “0 sections” card that suggests a finished schedule.
4. Source metadata belongs beside the relevant section or result. Show a supplied snapshot time
   once where useful. Recommendations show only server-supplied reasons; conflicts show the
   identifiable pair with icon, text and border treatment.

Remove the opening instruction box (“Ask for a course, add sections…”) and generic repeated
“could not verify” footnotes. Explain a concrete missing field only when it affects the requested
step. Keep one concise footer that registration is completed manually in SDU. No credit-limit
validation or recurring warnings are added by this flow.

Do not auto-apply a preview. The canvas labels it **Preview** until Apply variant saves it, then
shows the saved state. Keep the existing draft and latest context visible while asking about a
change. Do not show sample schedule sections inside a live SDU conversation.

### Weekly table in the canvas

The weekly table is the primary canvas view, visible without expanding an optional overview.
Before Apply, show one selected timetable alternative in the table, with variant buttons above
it. Switching variants changes only the preview. Apply saves that exact variant and its supplied
preferences; after Apply, the table shows the saved sections. Keep preview and saved-state labels
distinct. Existing chat replies keep their compact agenda presentation.

Show Monday through Saturday, including empty days, and Sunday when returned meetings use it.
Place meetings at their actual minute offsets; each block includes the course/section, meeting
time, teacher and room. Missing teachers/rooms are labelled as unavailable. Sections without
meeting times remain listed below the table. Reported conflicts use the readable agenda with
both sections and conflict labels visible rather than hiding an overlapping block.

At 360px the same table remains available in a keyboard-focusable horizontal scroll region;
the page itself must not overflow. Sticky day/time headings preserve orientation. A Table/List
switch provides the stacked agenda at every size. Loading, source/save errors, retry and stale
preview handling retain the existing canvas behaviour. No timetable rules are computed in UI.

## 4. States

| State | Presentation and next action |
| --- | --- |
| Default | Greeting/context summary, one current question and an actionable canvas. Composer supports a direct custom request. |
| Loading | Preserve existing thread, selections and canvas. Match the context/question or timetable layout with Skeleton; announce “Loading your SDU registration data…” or “Building schedule options…”. Do not show an empty page. |
| Empty study plan | Name the missing study-plan data and offer another task or retry. Do not fabricate selectable courses or imply that every catalog course is currently available. |
| Empty draft | “Choose courses to build your schedule.” Choose courses opens/focuses the current courses question. This is an informational state. |
| Missing program or prerequisite data | Name the missing item once. Continue catalog selection or timetable work where supported; do not turn absent prerequisite rules into an eligibility claim or block unrelated scheduling. |
| Source/network error | “Could not load registration data. Try again.” Retry the failed request, retaining answers and draft. SDU expiry presents the existing sign-in recovery. Raw exceptions are never shown. |
| Build returns no variant | Render the service's unavailable courses and blocking pairs. Offer Change courses or Change preferences; an incomplete search is labelled accordingly and does not assert infeasibility. |
| Disabled | Submit without an answer explains “Choose at least one course to continue.” During submission say “Saving your answer…”. A course with a confirmed lock includes its returned prerequisite code/title; unavailable data is not a confirmed lock. |
| Validation | Reject stale question IDs, unknown options, malformed custom answers and contradictory preferences inline. Preserve the answer in progress. “Your plan changed in another tab. Reload the saved plan.” recovers through the existing revision handling. |

While a submission is pending, prevent duplicate submissions without clearing the card or custom
text. Retry reuses the request identifier. Dismissing a required question keeps the goal open and
allows the student to answer via the composer. Only optional preference stages expose Skip; Skip
means preserve existing preferences, not silently clear them.

## 5. Mobile behaviour

At 360px and up, show the chat first. The active card and composer stay reachable; cap a long
question's dock and scroll its options, as the current workspace does. All selection rows and
actions have at least 44px touch targets. Course options wrap their title and metadata without
horizontal scrolling. Switching to the canvas preserves an unsubmitted answer and moves focus
to the canvas heading. Returning restores the same stage and typed custom answer.

Use the existing schedule shortcut to open the canvas, labelled with progress (“3 courses selected”
before construction, “6 sections saved” after apply). In the canvas, timetable meetings are shown
using the weekly table with an optional `LiveMeetings` list at every width, as specified below.
Do not open the canvas over an active question automatically on a phone. Announce preview
availability and update the schedule shortcut so the student can open it.

## 6. Desktop behaviour

Reuse the current split breakpoint at 1024px, history rail, resize handles and pane controls. Chat
and active question occupy the left workspace pane; the right pane shows task progress and
timetable comparisons using real returned data. Avoid stretching a single question across the
entire screen. Existing expand/collapse controls remain secondary. Generating a preview opens
the canvas when space permits without interrupting an unfinished answer.

## 7. Component mapping

| Element | Reuse |
| --- | --- |
| Workspace, history, composer and canvas entry | `RegistrationAssistantPage` and `useAssistantConversations` |
| Structured goal/course/preference decision | Existing `QuestionCard`, with typed server-question mapping and localized internal copy where the assistant language requires it |
| Loading | `Skeleton` |
| Source failure, empty catalog, concrete gaps | `Alert`, `EmptyState`, existing `Button` |
| Course details and actual section selection | `AssistantSections`, `CourseCard`, `SectionRow` |
| Canvas shell and saved state | `ScheduleCanvas`, `LiveCanvasBody`, `useAssistantDraft` |
| Preview and apply | `TimetableAlternatives` |
| Meeting list / weekly comparison | `LiveMeetings`, `LiveWeekCalendar` |
| Explicit preference editing | `DraftPreferences` |
| Deterministic checks | `DraftChecks` |

No new primitive is needed. A small feature composite may map server questions onto QuestionCard
because the primitive must remain independent of courses, assistant tools and API requests.
Any frontend generated type changes come from `make api`; generated files are never hand-edited.
All colours, spacing, shapes and motion use existing tokens. The existing ask/pop motion signals
question arrival and choice confirmation, honors reduced motion, and does not delay input.

## 8. Accessibility notes

Keep the current page heading, visual focus order and keyboard-operable pane controls. Use the
QuestionCard's native radio/checkbox group semantics and scoped shortcuts; typing digits in a
custom answer or composer must never select an option. Label the custom-answer field and tie
validation to it with `aria-describedby`. Back and Change are actual buttons.

Announce context loaded, the new question, answer saved, preview ready and variant saved using
one polite live region; do not read the whole history again. Focus a new current question only
after the student's action caused it, and keep focus stable during passive history polling.
On retry, focus the recoverable error or retried decision rather than the page top. A question
retains stable identity when moved between responsive subtrees.

The canvas remains readable as a meeting list. A timetable conflict uses an icon plus a text
description naming both sections, with distinct borders in the grid. Source labels and states
such as Preview/Saved/Unavailable use text as well as colour. Preserve visible focus and the
WCAG contrast rules of the design system.
