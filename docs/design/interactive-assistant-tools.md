# Interactive assistant tools

Direct user request: improve the AI assistant's reliability and make the website interactive,
including tools used from the frontend and backend. This specification covers the existing
authenticated assistant workspace; it does not introduce a new registration capability.

## 1. User goal

As a student, I can start a registration check directly, understand which backend tools produced
the answer, and continue with the returned courses, sections or timetable.

The existing workspace already supports guided questions, saved chats, section selection,
timetable previews, applying a variant, and retrying saved turns. The gap is discoverability and
visibility: the composer attachment button currently does nothing, and `tools_called` is never
shown. Preserve the existing product layout and improve this end-to-end path.

Acceptance criteria derived from the request:

- A working Tools control exposes the five registration operations already supported by the
  assistant: browse courses, find sections, check prerequisites, build a timetable, check the
  saved plan.
- Clicking an operation sends a typed, allowlisted backend action. Its intended operation does
  not depend on the model interpreting a display label. The same action works with the optional
  model unavailable.
- Missing course choices use the existing server-generated question flow. Backend services own
  eligibility, schedule generation and conflict decisions.
- The completed response shows readable names of tools actually called. Missing data stays an
  informational result; it must never appear as a verified eligibility or conflict-free result.
- Tools preserve the draft until the student explicitly adds a section or applies a timetable.
  Persisted turns and retries preserve the selected action and its request identity.
- The controls and result activity remain usable by keyboard and at 360px.

## 2. Primary action

The composer retains **Send message** as its single primary action. Tool operations are secondary
shortcuts into the same conversation. A structured question retains its existing **Continue**
action while the student is supplying required input.

Replace the inactive **Add attachment** control with a labelled **Tools** toggle using the existing
Button primitive and a Lucide tool icon. It opens an inline action tray immediately above the
composer. Do not suggest file upload support.

| Secondary action | Backend intent | Behaviour |
|---|---|---|
| Browse courses | `list_courses` | Show courses from the current session's study data. |
| Find sections | `list_sections` | Ask for a course, then show the existing selectable section rows. |
| Check prerequisites | `check_eligibility` | Ask for a course, then show the service verdict and reasons or missing rules. |
| Build timetable | `build_timetable` | Use the guided course/preferences flow and return comparable variants. |
| Check saved plan | `check_draft` | Check current saved sections; when empty, explain and offer course selection. |

Keep each label and hint in the existing language copy mechanism (`en`, `ru`, `kk`), using the
current conversation language. Operations are described in student terms; registry identifiers
are not button labels.

## 3. Information hierarchy

1. The student's request or readable action label, followed by the assistant's grounded answer.
2. Existing actionable results: course references, `AssistantSections`, prerequisite reasons,
   `TimetableAlternatives`, and the saved-plan canvas. Existing timestamps and missing-data
   caveats remain attached to their results.
3. A compact **Tools used** row within the response, with neutral labelled badges or a short
   list. Map known names such as `get_student_context` to “Study data”, `get_study_courses` to
   “Course catalog”, `ask_question` to “Course or preference question”, `list_sections` to
   “Sections and seats”, `check_eligibility` to “Prerequisite check”, `build_timetable` to
   “Timetable builder”, and `check_draft` to “Saved-plan check”. Preserve distinct backend names
   when deduplicating; tolerate unfamiliar names with a readable neutral fallback.
4. The optional Tools tray and composer stay available below the active question.

The tray contains a short heading (“Registration tools”) and the five secondary buttons. Opening
or closing it preserves the typed message and unsubmitted question selection. After an operation
is submitted, collapse the tray and show its readable label in the conversation. Do not show an
empty user bubble for an action with no free-text message.

Do not present percentages, elapsed execution stages, or per-tool success states that the server
has not reported. `tools_called` currently provides names only: “used” does not mean “passed”.
Do not show raw request arguments, internal prompts, student identifiers or tool JSON.

Backend dependency: extend `AssistantTurnRequest` with `action="run_tool"` and `tool` drawn from
the five backend intents above. `tool` is required exactly for `run_tool`; tool requests contain
no message text or structured answer. Resolve courses and sections from the owned conversation
and draft, asking a server-generated question when needed. Preserve `tool` on `AssistantTurnRead`
and include it in request retry matching; regenerate the frontend client before consuming this
contract. Tool names must describe actual service/tool execution on both guided and direct paths,
including partial or missing-data results. A new streaming activity contract is optional; without
one, retain the existing backend status text while waiting.

## 4. States

| State | Display and next action |
|---|---|
| Default | Tools toggle is reachable beside the composer. Opening it shows five secondary operations. The current chat and question remain visible. |
| Loading | Keep the existing transcript and response skeleton. Show server progress or “Running registration check…” and disable action submission with “Wait for the current response before running another tool.” Do not simulate tool completion. |
| Empty chat | Once a saved workspace can be created, tools can begin the same guided flow as a message. A deliberately cleared workspace retains its existing New chat action and explains that a chat is needed before running tools. |
| Empty result | Keep the backend explanation and next step: choose another course, choose courses for an empty plan, or reconnect/update source data. A catalog with no courses must not imply all courses are unavailable. |
| Missing data | Render `insufficient_data` as an informational message with the reported reason. Tool activity remains neutral; an unavailable prerequisite rule never becomes an eligible verdict. |
| Error | Show the existing safe request error and a visible Retry control. Retry resubmits the exact action with the same request UUID and fresh conversation revision where required. Preserve typed message and question selections. |
| Disabled | Busy or unloaded workspace controls show a nearby textual reason. The Tools toggle may remain operable to inspect capabilities while operation buttons are disabled. |
| Validation | Required course/preference input uses `AssistantQuestionCard` field feedback. Do not invent local course-code or eligibility rules. A rejected stale question explains that the latest question must be answered. |

The tools themselves only request information or generate previews. Existing explicit section
selection and Apply controls continue to own draft mutations and revision checks.

## 5. Mobile behaviour

At 360px, keep the existing single-pane chat/canvas navigation. The inline tray fits the composer
width with wrapping labels and a single-column list of buttons; no horizontal scrolling. Every
toggle, operation and retry target is at least 44px high. Tool badges wrap and long fallback names
break rather than widening the message bubble.

The tray is collapsible and its content may scroll within available composer space. It must not
push the input off-screen when a long question is open. Keep the current question's scroll cap
and allow the student to collapse the tray before answering. No hover-only information.

## 6. Desktop behaviour

Retain the history rail, conversation pane and timetable canvas. The tray uses a wrapping row or
two-column group within the conversation pane, never the entire viewport. Extra width remains
available for comparing the grounded response with the saved timetable. Do not open a separate
tool dashboard or replace the canvas with execution logs.

## 7. Component mapping

| Element | Reuse or composition |
|---|---|
| Tools toggle and operations | Existing `Button`, secondary/ghost variants; Lucide icons. |
| Compact tool activity | Existing `Badge` with neutral tone or semantic list, within an `AssistantToolActivity` feature composite. A feature composite centralizes backend-name labels without adding a primitive. |
| Inline tray | Small `AssistantToolActions` feature composite from existing buttons; owns only disclosure and action selection, not domain decisions. |
| Missing data and failures | Existing `Alert` and current response/retry presentation. |
| Loading | Existing `Skeleton` and backend SSE status message. |
| Missing course/preference input | Existing `AssistantQuestionCard` / `QuestionCard`. |
| Section results | Existing `AssistantSections` / `SectionRow`; preserve Add/Replace actions. |
| Timetable and plan checks | Existing `TimetableAlternatives`, `LiveCanvasBody`, `DraftChecks`. |
| Copy | Extend `guidedCopy` or a small assistant-specific copy map for the same supported languages. |

Use existing semantic tokens, radii and focus styles. No new palette, display typography,
decorative transitions or tool-specific button primitive is needed.

## 8. Accessibility notes

Use a real disclosure button with `aria-expanded` and `aria-controls`; give the tray a visible
heading and an accessible group name. This is a group of regular buttons, not a menu requiring
arrow-key navigation. Keyboard order follows the rendered tray, toggle, input and Send controls.
When closing the tray while focus is inside it, return focus to the Tools toggle. After submission,
keep focus stable on that toggle or the composer; do not move focus on every arriving SSE status.

Announce a concise result through the existing polite live region, for example “Prerequisite
check finished. Academic rules are missing.” Static tool badges are not additional live regions.
Do not label each invoked tool successful unless the server explicitly reports that status.

All buttons have visible focus rings and text labels or an accessible name. Icon meaning has text
beside it. Conflicts and locked verdicts retain an icon plus explicit text; informational missing
data is distinguishable without colour. Timetables keep their list representation and the global
reduced-motion setting remains effective.
