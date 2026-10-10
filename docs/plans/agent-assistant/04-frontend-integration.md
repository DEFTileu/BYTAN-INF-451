# Step 04 — Connect the agent to the existing frontend

Status: implemented; see [actual evidence](IMPLEMENTATION.md). Baseline: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, after PR #87.

The student uses the existing assistant workspace. The backend selects and executes tools, asks
for missing information, and returns structured results. React renders those results, retains
the saved plan, and lets the student explicitly apply a timetable.

## 1. Entry conditions

Complete [Step 00](00-baseline-and-contract.md), [Step 01](01-openrouter-provider.md),
[Step 02](02-agent-loop-and-tools.md), and [Step 03](03-clarification-and-state.md) first.
Use [the runbook](AGENT_RUNBOOK.md) for assignment and stopping rules. The acceptance IDs below
are defined in [Step 05](05-validation-and-handoff.md).

Before changing frontend code, verify that the backend can complete this fixture scenario:

1. The student asks to build a schedule with Friday free; the fixture deliberately leaves the
   required-versus-preferred choice materially ambiguous.
2. The assistant asks whether Friday is required to be free or only preferred. A separate
   fully specified request proceeds directly without repeating this question.
3. An answer resumes the task and reaches the deterministic timetable tool.
4. The response contains backend-built timetable alternatives and their actual search metadata.
5. The saved draft has not changed; explicit Apply is the save boundary.

Do not expand the first slice into a new chat screen, website navigation agent, or general-purpose
UI tool executor. Add other read capabilities after this complete scenario works.

## 2. Read these files before editing

| File and symbol | Reason to read it |
|---|---|
| [CLAUDE.md](../../../CLAUDE.md), [AGENTS.md](../../../AGENTS.md) | Ownership, deterministic rules, generated contract, human merge |
| [React frontend skill](../../../.claude/skills/react-frontend/SKILL.md), [API contract skill](../../../.claude/skills/api-contract/SKILL.md) | Query ownership, generated types, contract regeneration |
| [Design system](../../design-system.md), [design-system skill](../../../.claude/skills/design-system/SKILL.md) | Product UI states, tokens, keyboard/mobile behavior |
| [RegistrationAssistantPage.tsx](../../../frontend/src/pages/RegistrationAssistantPage.tsx): `RegistrationAssistantWorkspace`, `submitLiveMessage`, `submitQuestion`, `applyLiveVariant`, `currentQuestion`, `currentPreview` | Existing integration, active chat isolation, explicit Apply and preview revision checks |
| [useAssistantConversations.ts](../../../frontend/src/features/assistant/useAssistantConversations.ts): `useAssistantConversations`, `send` | Account-scoped query keys, URL chat selection, request UUIDs, retries, persisted pending turns |
| [useAssistantChat.ts](../../../frontend/src/features/assistant/useAssistantChat.ts): `useAssistantChat` | Generated SSE client, terminal error handling, transport interruption, auth/session handling |
| [AssistantQuestionCard.tsx](../../../frontend/src/features/assistant/AssistantQuestionCard.tsx): `AssistantQuestionCard` | Maps generated question/answer types to the existing primitive |
| [QuestionCard.tsx](../../../frontend/src/components/ui/QuestionCard.tsx): `QuestionCard` | Keyboard choices, single/multiple selections, custom answers, disabled and answered states |
| [useQuestionDrafts.ts](../../../frontend/src/features/assistant/useQuestionDrafts.ts): `useQuestionDrafts` | Account-scoped session storage for unsubmitted choices; not server continuation state |
| [AssistantToolActions.tsx](../../../frontend/src/features/assistant/AssistantToolActions.tsx), [AssistantToolActivity.tsx](../../../frontend/src/features/assistant/AssistantToolActivity.tsx) | Existing manual tools and final activity display from PR #87 |
| [useAssistantDraft.ts](../../../frontend/src/features/schedule/useAssistantDraft.ts): `useAssistantDraft` | Revisioned draft mutations, errors, saved alternatives |
| [ScheduleCanvas.tsx](../../../frontend/src/features/schedule/ScheduleCanvas.tsx), [LiveCanvasBody.tsx](../../../frontend/src/features/schedule/LiveCanvasBody.tsx), [TimetableAlternatives.tsx](../../../frontend/src/features/schedule/TimetableAlternatives.tsx), [CanvasTimetablePreview.tsx](../../../frontend/src/features/schedule/CanvasTimetablePreview.tsx) | Existing canvas, factual meetings, alternative selection, explicit save action |
| [assistant.py schemas](../../../backend/app/schemas/assistant.py): `AssistantChatResponse`, `AssistantStreamEvent` | Actual public result and stream union |
| [assistant_questions.py](../../../backend/app/schemas/assistant_questions.py): `AssistantQuestion`, `AssistantQuestionAnswer`, `QuestionStage` | Bounded questions and server-owned answer values |
| [assistant_conversations.py schemas](../../../backend/app/schemas/assistant_conversations.py): `AssistantTurnRequest`, `AssistantTurnRead` | Actual actions, request ID, revision and turn states |
| [assistant_drafts.py schemas](../../../backend/app/schemas/assistant_drafts.py): `AssistantDraftUpdate` | Actual Apply mutation; there is no public proposal acceptance API in this baseline |
| [assistant conversation routes](../../../backend/app/api/routes/assistant_conversations.py), [assistant draft routes](../../../backend/app/api/routes/assistant_drafts.py) | Existing operations and status codes |

Also read the tests named in section 8. They describe behavior that this change must preserve.
Check symbols against the current implementation before using them; this plan is anchored to the
baseline above and future changes may move a symbol.

## 3. API-first gate

The baseline public stream has `status`, `result`, and `error` events. Its question stages are
`goal`, `courses`, and `preferences`. Its persistent actions are `message`, `start`,
`change_courses`, `change_preferences`, and `run_tool`. A pending-question cancellation action,
arbitrary `agent` question stage, per-tool progress event, or public continuation field does not
exist merely because this document describes a desired behavior.

Follow this sequence for every public shape change:

1. The backend owner updates bounded Pydantic schemas and any affected routes in the same branch.
2. The backend owner tests serialization, old persisted results, invalid input, and the generated
   stream schema. Stored native model messages and continuation state stay private to the backend.
3. Run `make api` from the repository root. Inspect `backend/openapi.json` and generated changes.
4. Frontend imports the resulting types and operations from `@/api/generated`.
5. After intentional generated changes are committed, run regeneration again and verify that it
   produces no additional contract diff.

Do not edit `frontend/src/api/generated/`, copy a server DTO into a local type, use `any`, cast a
new event into the old union, or invent a field to unblock the frontend. If a needed public
contract is absent, report the precise field/behavior to the backend owner and continue with
independent rendering work. A local view model may derive presentation state from generated
types; it must not recreate the server's continuation or domain decisions.

For the first slice, prefer the existing final `question` and structured timetable response plus
the existing `status` event. Add intermediate tool events only when useful progress cannot be
expressed with those events and the backend contract is already implemented.

## 4. Allowed change boundary

Primary edit area: `frontend/src/features/assistant/`, its tests, and the smallest integration
changes in `frontend/src/pages/RegistrationAssistantPage.tsx` and its tests. Existing schedule
components may receive small typed props or presentation changes needed for agent results.
Use existing components and design tokens. Extract a focused hook/component if new coordination
would make the large workspace component harder to understand; do not restructure the entire page.

Preserve all of these behaviors:

- Existing chat URL selection, rename/delete/history pagination, account isolation, and saved drafts.
- Course catalog navigation, account/profile dialogs, login/session expiry, and route behavior.
- Canvas pane selection, manual course/section controls, notes, checks, preferences and Apply.
- The manual Tools menu and `run_tool` turns from PR #87. Manual requests remain allowlisted backend
  commands; they are not transformed into arbitrary model calls.
- Existing demo/mock feature flag behavior and separation from live SDU data.
- Composer text, question choices, reading position, focus, and existing reduced-motion behavior.

Forbidden in this step:

- OpenRouter calls or API keys in the browser; provider secrets belong only to the backend.
- Model-generated JavaScript, raw HTML, arbitrary callbacks, URLs, or DOM actions executed as tools.
- A new agent SDK, UI SDK, global store, queue, new route hierarchy, or replacement SSE transport.
- Eligibility, timetable overlap, scores, hard constraints, section pairing, or academic rules in UI.
- Applying a timetable or saving changed plan preferences on receipt of an assistant result.
- Silently deleting manual tools, tests, historical messages, or the existing saved plan.

## 5. Implement the first complete interaction

### 5.1 Keep submission and history on the current path

Use `useAssistantConversations.send` and the generated `streamAssistantTurn` operation for owned
conversations. Preserve UUID reuse for a retry of the same payload and allocate a new UUID for a
new answer or changed intent. A click and a stream reconnect must not create a second paid request.

Retain account/chat guards around delayed responses. A reply from a previously selected chat or
logged-out account must not update the active canvas, composer, or session state (AA-15).
Use the current query invalidation/cache updates rather than reloading the whole page.

### 5.2 Render questions using existing components

Render the server-issued question through `AssistantQuestionCard` and `QuestionCard`. Submit
`AssistantQuestionAnswer.question_id` and selected option IDs; labels are presentation only.
Keep unsubmitted drafts keyed by account, conversation and question ID. Session storage only
retains local typing; the backend owns whether a question is still open.

The first schedule question fits the existing `preferences` stage. Preserve its current bounds
and distinguish server-owned options for required Friday, preferred Friday, and no such preference
according to Step 03. Do not reuse the special UI option ID `any` with a different meaning: the
current question wrapper has preference-specific selection behavior for that ID.

Step 03 proposes `AssistantQuestion.purpose` with legacy default `guided` and native value
`clarification`; it is not in the baseline. After backend implementation and client generation,
use a localized Continue label for clarification questions. Keep the existing guided Build label
and special `any` selection handling only on guided questions. The shared stage alone must not
imply that answering a clarification will immediately build a timetable. Cover old stored
questions with the missing/default field and new clarification cards in tests (AA-20/21).

Both a button answer and an ordinary composer answer must work (AA-03). The frontend sends text
through the existing message path; backend Step 03 interprets it against the pending question.
Do not parse Russian intent, preference constraints, or "second variant" in React. Historical
answered/invalidated cards remain readable and cannot submit a fresh answer.

Cancellation or "I changed my mind" follows Step 03's implemented contract. If it uses a public
action, generate that action before rendering its button. If it uses a text message, send that
message through the normal owned turn path. Closing a card locally is not server cancellation.

### 5.3 Show tool progress without exposing internal protocol

Use short action-oriented status text such as "Checking course availability" and "Building
alternatives". Render final `tools_called` through `AssistantToolActivity`. A completed activity
list is not evidence that every tool succeeded; final status and structured results determine
the message.

Native model call IDs, prompts, hidden reasoning, raw arguments and private continuation state
are backend details and do not belong in the chat. Never show raw provider exceptions. Keep the
saved plan visible while the agent works; do not clear a useful preview just to display a spinner.

### 5.4 Render timetable alternatives and stable references

Use returned `BuildTimetableResponse`, `TimetableRead` and normalized section details in the
existing `TimetableAlternatives` / `CanvasTimetablePreview` / `LiveCanvasBody` components.
Display scores/reasons, missing data, incomplete search and section-pairing uncertainty exactly
as the backend reports them. `search_complete=false` means more results may exist (AA-07).
Do not invent a schedule from assistant prose or turn an unknown fact into a default value.

Keep displayed variant order tied to its originating result/turn. "Second variant" refers to
the second variant of that stored result, not a newly sorted list or model-invented section IDs.
Backend Step 03 must resolve the result reference and verify context; the frontend uses the
generated shape that actually exists. Any additional stable reference field is a backend-first
contract change, not permission to introduce an ungenerated `proposal_id` (AA-04).

Seat data remains a source snapshot with receipt time. Course/section IDs, meeting times,
instructors, eligibility and explanation reasons come from structured tool data (AA-16).
Allow chat prose to explain those data without duplicating their calculation in TypeScript.

### 5.5 Preserve explicit Apply and stale-result handling

`applyLiveVariant` currently calls the revisioned draft update path and reads the latest draft
revision. A response must never call that function automatically. Merely discussing or selecting
a displayed variant may change the preview, but does not save course/section IDs or preferences.

Keep the existing origin-turn `draft_revision` comparison for actionable previews. When applying
a preview, submit that original revision as the update's expected revision; do not refresh or
rebase it to the latest draft revision between the click and the request. Revalidate after manual
draft edits, preference changes, chat changes, and reload. Historical variants may stay
inspectable with a visible stale explanation; their Apply control is disabled (AA-06). On server
rejection, keep the saved plan, reload its actual revision and offer recalculation.

The server rejects an Apply carrying a stale expected revision even when a caller bypasses the UI
guard. Backend Step 03 resolves conversational result references against owned history. The
current draft update API does not prove that arbitrary valid section IDs submitted with the
current revision originated in a proposal; Step 06 defers that separate provenance capability.
Do not claim such proof in this release.

Apply changes the BYTAN draft. It never registers the student in SDU.

## 6. Required UI states

| State | User-visible behavior | State source and guard |
|---|---|---|
| Loading history/draft | Keep workspace layout; matching skeletons and accessible loading text | Query states; no synthetic live student facts |
| Executing | Submitted message appears immediately, short progress updates, no duplicate submission | Current owned pending turn/mutation; retain draft and reading position |
| Awaiting answer | One active question, enabled choices/text, saved plan visible | Completed response with a valid pending question; the server lease is released |
| Submitting answer | Retain choices/text, announce saving, prevent duplicate answer | Mutation state, same question ID and request UUID on retry |
| Invalid answer | Inline reason tied to the input; preserve entered answer | Safe backend validation; do not silently choose an alternative |
| No alternatives | Explain returned reasons and distinguish incomplete search from exhaustive no result | Structured builder result, not absence of prose |
| Insufficient data | Name missing information and offer the supported next action | Tool `insufficient_data`; ordinary informational state |
| Failed/interrupted | Preserve user input and saved choices; display safe failure and explicit retry | Persisted terminal state or transport error; re-fetch before deciding retry |
| Stale question/preview | Explain that the plan/task changed; allow recalculation, disable stale action | Server invalidation and originating draft/result revision |
| Cancelled/new intent | Old question readable but inactive; new task starts without old pending inputs | Backend-confirmed transition; do not fake it by hiding a card |
| Reload/reopen chat | Restore server-owned question/result; local choices match only the same question | History + draft queries; no repeated bootstrap or new model request |
| Apply saving/failure | Announce save; failure preserves old saved plan and offers appropriate retry/reload | Revisioned draft mutation; no optimistic factual success message |
| Authentication/source expiry | Existing session handling and navigation remain intact | Existing error code handling; no repeated paid POST |

Awaiting human input is not an active processing lease. Do not leave the workspace disabled by a
persisted `pending` turn after a question has been returned (AA-10, AA-11).

## 7. Keyboard, mobile and focus requirements

- Use real buttons, labelled inputs and the current `QuestionCard` semantics. Disabled controls
  explain the reason in visible text, rather than only a tooltip or color.
- Opening/closing the Tools menu preserves composer text and current question choices. Escape
  closes the menu and returns focus to its trigger, as covered by the existing registration-tools
  tests. Do not let the new agent card capture those keyboard actions.
- Announce progress, arriving question, completed result and save/error through the existing live
  region. Avoid announcing every token or tool argument.
- New results do not pull a student back to the bottom if they scrolled up to read history.
  Keep the existing focus and scroll behavior; no automatic focus on every tool update.
- At 360px width, a long card remains scrollable without pushing the composer off screen. Keep
  the existing pane switches; timetable data has a readable list presentation and 44px targets.
- Desktop preserves chat/canvas comparison. Do not add a modal for every clarification.
- Respect reduced motion and existing animation tokens. Conflicts retain text and icon, not color
  alone. Raw model HTML is never rendered.

## 8. Verification and handoff

Extend the closest existing tests. Add behavior coverage at the generated API boundary, query by
accessible role/name, and do not mock away the component being tested.

| Existing test | Preserve / add |
|---|---|
| [RegistrationAssistantPage.test.tsx](../../../frontend/src/pages/RegistrationAssistantPage.test.tsx) | Guided schedule→question→preview→Apply; text answer; cancelled/stale question; second stored variant; manual tools; no automatic save |
| [useAssistantChat.test.tsx](../../../frontend/src/features/assistant/useAssistantChat.test.tsx) | Status before result; terminal error; interrupted stream; no repeated paid POST; account change guard |
| [useAssistantConversations.test.tsx](../../../frontend/src/features/assistant/useAssistantConversations.test.tsx) | Identical retries reuse UUID, changed answers use a new UUID, reload and stale revisions |
| [QuestionCard.test.tsx](../../../frontend/src/components/ui/QuestionCard.test.tsx) | Single/multiple/custom answer keyboard states and bounded input |
| [TimetableAlternatives.test.tsx](../../../frontend/src/features/schedule/TimetableAlternatives.test.tsx), [CanvasTimetablePreview.test.tsx](../../../frontend/src/features/schedule/CanvasTimetablePreview.test.tsx) | Grounded meetings, variant order, incomplete search, explicit Apply |
| [AssistantToolActivity.test.tsx](../../../frontend/src/features/assistant/AssistantToolActivity.test.tsx), [AssistantSections.test.tsx](../../../frontend/src/features/assistant/AssistantSections.test.tsx) | Existing activity labels, factual details, snapshots and unknown data |

From the repository root, run `make frontend-check`. For a focused development pass, run from
`frontend/`:

```bash
npm test -- --run src/pages/RegistrationAssistantPage.test.tsx src/features/assistant/useAssistantChat.test.tsx src/features/assistant/useAssistantConversations.test.tsx
```

Focused tests do not replace the final lint/typecheck/test/build gate. Manually check the scenario
at desktop and 360px, keyboard-only, reduced motion and reload; report actual evidence through
[Step 05](05-validation-and-handoff.md). An unrun browser check is `NOT RUN`.

Handoff must identify changed public contract fields, generated files, preserved manual paths,
remaining limitations, and acceptance IDs with evidence. If the backend has not implemented
resume, cancel or reference validation, say so explicitly; a rendered card is not proof that the
backend supports the behavior.
