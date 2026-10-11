# Step 03 — Interactive clarification, typed state and resume

Status: **Implemented; see [actual evidence](IMPLEMENTATION.md). The steps below retain the design contract.**

Baseline: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, including merged PR #87.
Prerequisites: [00 — Baseline and contract](00-baseline-and-contract.md),
[01 — Native provider](01-openrouter-provider.md),
[02 — Bounded loop](02-agent-loop-and-tools.md) and the [runbook](AGENT_RUNBOOK.md).
Coordinate this contract before [04 — Frontend integration](04-frontend-integration.md).

## Read-first map

| Existing path / symbol | What it establishes |
|---|---|
| [Backend skill](../../../.claude/skills/fastapi-backend/SKILL.md), [API skill](../../../.claude/skills/api-contract/SKILL.md), [AI skill](../../../.claude/skills/ai-ml-engineering/SKILL.md) | Layered persistence, compatible public types, compact and private model context. |
| [question schemas](../../../backend/app/schemas/assistant_questions.py): `AskQuestionInput`, `AssistantQuestion`, `AssistantQuestionAnswer`, `AssistantFlowState` | Stages currently `goal`, `courses`, `preferences`; questions have server-created IDs, bounded options and strict extra-field rejection. |
| [question service](../../../backend/app/services/assistant_questions.py): `AssistantQuestionService.ask` | Creates a validated question ID; does not enforce grounding or pause a loop by itself. |
| [conversation schemas](../../../backend/app/schemas/assistant_conversations.py): `AssistantTurnRequest`, `AssistantTurnRead` | Request UUID, conversation revision, manual actions, optional structured answer; client cannot submit draft context. |
| [conversation service](../../../backend/app/services/assistant_conversations.py): `stored_input`, `visible_input`, `PreparedTurn`, `prepare`, `validate_answer`, `stream` | Retry identity encoding, latest-result parsing, structured-answer validation, completion/replay and context merge. |
| [repository](../../../backend/app/repositories/assistant_conversations.py): `begin`, `finish`, `latest_result`, `turns`, `TURN_LEASE` | Account/data-source scope, atomic admission, replay, claim fencing, interruption recovery and processing lease. |
| [models](../../../backend/app/models/assistant_conversation.py): `AssistantTurnModel.result`, `draft_revision`, conversation preferences/targets | Existing JSON result column and integer revision; no separate native agent state column. |
| [assistant schemas](../../../backend/app/schemas/assistant.py): `AssistantChatResponse`, `AssistantStreamEvent` | Response/result/question fields, SSE `status`/`result`/`error`; result is typed, not arbitrary public JSON. |
| [guided orchestration](../../../backend/app/ai/orchestration/guided_assistant.py): `GuidedAssistant.run`, `_question`, `_build` | Existing deterministic question interpretation and manual action override behavior. |
| [conversation state](../../../backend/app/ai/schemas/conversation.py): `ConversationState.apply`, `PreferencesDelta`, `StoredPreferences` | Preference merge/clear behavior; its optional `student_id` must never be forwarded into model context. |
| [draft schemas](../../../backend/app/schemas/assistant_drafts.py), [draft service](../../../backend/app/services/assistant_drafts.py), [draft repository](../../../backend/app/repositories/assistant_drafts.py) | Saved plan remains an owned, revision-checked aggregate changed only by explicit application operations. |
| [conversation routes](../../../backend/app/api/routes/assistant_conversations.py): `stream_assistant_turn`, `get_assistant_conversation` | Existing durable endpoints; no separate answer/resume endpoint is needed for the MVP. |

## Minimal objective

A model-selected question appears as the existing interactive card. The HTTP turn completes
with that question and releases its claim. A later text/button answer resumes the same bounded
task with a proper native tool result; a reload restores the question without a model/SDU call.

Reuse current tables, request UUIDs, ownership checks, revisions and public result/question DTOs,
with the small proposed question-purpose extension below.
Do not keep a worker/socket/transaction alive while waiting for a human. Do not add an
`awaiting` database status: an unanswered question is a **completed** turn with a pending
clarification in its typed task state. `pending` remains an executing/recoverable processing
turn, not a human waiting state.

## Allowed and forbidden change areas

Allowed:

- Small typed internal state models and a result-storage codec in `backend/app/ai/schemas/` or
  a narrowly named service helper. These are proposed additions.
- `AssistantConversationService` prepare/read/replay/finish mapping and validation.
- Agent question handling in orchestration, server option validation/mappings and a typed
  answer-result projection. `AssistantQuestionService` may remain the ID generator.
- Narrow repository/service tests needed to preserve scope, fencing and atomicity.
- The proposed additive question-purpose field below; any further public field needs a concrete
  UI/recovery requirement. Update Pydantic schema, regenerate and coordinate Step 04.

Forbidden:

- New run/proposal/step/checkpoint tables or queues, changes to SQL columns without a separate
  demonstrated requirement, and blanket rewriting of historic turn rows.
- Storing hidden reasoning, chain of thought, unrestricted model messages, raw provider response
  bodies, full tool payloads or identifying context.
- Receiving authoritative `agent_state`, preferences, account, selected courses, call IDs or
  expected draft context from the browser. It sends its normal action/message/answer.
- Bypassing `begin`/`finish` claims or moving validation after admission so invalid answers
  leave revisions/claims behind.
- Altering saved draft content because an answer/model preferred a different option.

## Proposed storage contract — not existing types

The database column can hold JSON, but the current application **does not** transparently
support arbitrary additional state:

- `prepare` validates `latest_result()` as `AssistantChatResponse`.
- `read` validates `AssistantTurnModel.result` through `AssistantTurnRead.result`.
- completed replay passes `turn.result` to the typed SSE event.
- successful completion currently stores `result.model_dump(mode="json")`.

Adding a private dictionary beside those fields without changing all four paths would lose
state or break parsing. Use a single explicit codec with the following **proposed** versioned
wrapper in the existing JSON column:

```text
StoredAssistantTurnResult (proposed internal Pydantic type)
  storage_version: 1
  response: existing AssistantChatResponse
  agent_state: optional AgentContinuationStateV1 (proposed internal type)
```

`AgentContinuationStateV1` contains only the bounded operational information needed to resume:

| Proposed internal field | Purpose and constraint |
|---|---|
| `version` | Literal `1`; validate explicitly, reject unknown continuation semantics. |
| `phase` | `ready` or `waiting_for_answer`; separate from persisted turn processing status. |
| `language` / current application goal | Existing enum values, with no academic assertion. |
| `selected_course_codes` and effective preferences | Normalized server-validated choices/deltas, bounded to existing limits; draft remains separate. |
| `observed_draft_revision` | Revision against which selections/question/result were prepared. |
| `sanitized_task_request` | Short privacy-filtered task meaning; no full original history or transcript. |
| `result_references` | At most a few owned turn/result references needed for “second option”; resolve server-side, never arbitrary result JSON supplied by the client. |
| `pending_question` | Optional exact native ask call ID/name/validated arguments, server question ID, validated target slot and option-value mappings. Present only while waiting. |

Names are proposed internal names to settle in the implementation contract; they are not
existing fields on `AssistantChatResponse`. Use strict input models, explicit limits and safe
serialization. A native call ID is operational metadata, not a browser request UUID. The server
question ID is a third distinct ID used to reject stale answers.

The private wrapper is decoded before building history/SSE DTOs. The browser continues to see
the normal `AssistantChatResponse`; it does not need native call IDs or internal state. Existing
guided `flow` remains its own type and must not be filled with invented new stages.

Codec compatibility requirements:

1. Old unwrapped `AssistantChatResponse` JSON decodes as a legacy response with no native agent
   continuation. Its guided `flow` and questions remain usable on their existing path.
2. Known wrapper version decodes the response and validates bounded typed state.
3. Unknown state/storage version with a recoverable, valid response still permits history
   display; native execution must not guess how to resume it. Return a safe conflict/recovery
   response if a native answer is attempted, and let a fresh manual navigation/tool action reset
   the task. Do not crash all history reads or silently coerce unknown fields into version 1.
4. Corrupt state cannot authorize a tool or saved-plan change. If even the visible response is
   invalid, expose a bounded safe per-turn recovery result; never run a model while reading
   history or dump stored JSON into an exception message.
5. Every read/replay/prepare/finish path uses the same codec. Do not mutate a SQLAlchemy row's
   `result` merely to create the public DTO; map into an explicit response representation.
6. New agent completions store the versioned wrapper. Legacy compatibility is read support,
   not permission to write unbounded dictionaries. No database migration is necessary if the
   existing JSON column and SQL model remain unchanged; prove that with tests rather than
   adding an empty migration.

Disabling agent execution must retain this codec so already written history remains readable.
An older binary that only accepts raw `AssistantChatResponse` is not a safe rollback after
wrapper writes. Preserve the compatible decoder while reverting runtime routing, or separately
design and test a data-format downgrade before any old-binary rollout.

## Proposed public question-purpose extension

The current UI labels every `preferences` question's submit action as Build and applies special
selection handling to `any`. That is too specific for an agent clarification that may be followed
by another question. Add a bounded **proposed** field on server-produced `AssistantQuestion`:

```text
purpose: Literal["guided", "clarification"] = "guided"
```

Legacy rows missing the field decode as guided. The server sets clarification purpose for native
agent questions; the model does not choose the runtime branch through this field. Keep existing
stage enums. Generate OpenAPI/TypeScript in the same change. Step 04 uses purpose for a neutral
localized Continue label and restricts guided-only `any` handling to guided questions. This field
describes presentation, not private native call IDs/state or the next tool the model must choose.

## Sequenced implementation tasks

1. **Add codec fixtures and tests first.** Include a historic raw result, an old guided question,
   a new ready result, a new pending native question, an unknown version and malformed state.
   Assert the exact same public result shape for valid history and completed-request replay.

2. **Create server-grounded question semantics.** The existing question service validates shape,
   not option truth. Validate the call and target slot before generating its ID. Course options
   must come from the current normalized study/catalog choices; section options, if used later,
   from the relevant returned sections. Closed decisions such as goal or hard/soft preference
   use server-owned enum values and mappings. The model may phrase a localized question/label,
   but cannot make an unknown course, disabled option or arbitrary preference key authoritative.
   Keep existing `goal`/`courses`/`preferences` stages for the MVP; new stages require an explicit
   additive schema/client/UI change, not a string slipped into a dictionary.

3. **Define question-to-state mappings explicitly.** For example, server IDs `required` and
   `preferred` in a Friday question map respectively to validated deltas
   `required_free_days=["friday"]` and `preferred_free_days=["friday"]`. The labels are not
   parsed back into business values. Existing `any`/`after_10`/`before_18`/`friday_free` choices
   retain their current guided meaning; do not pass new agent choices into the guided `quick`
   dictionary. No-preferences, withdrawn preference and omitted preference are different cases.

4. **Pause immediately after a valid `ask_question`.** Use the generated question as the UI
   result. Save the exact validated native assistant call plus compact pending state, then
   finish the turn through its existing claim. Do not send the model an answered result yet.
   Do not perform more model calls or execute a guessed timetable after asking the question.

5. **Validate against fresh state inside the admission hook.** `prepare` already loads the
   latest completed result within `begin`'s `before_admit` callback. Preserve that behavior and
   decode fresh native state there. A stale question, invalid option or incompatible state must
   fail before revision increment/claim creation. Do not rely on state loaded earlier before
   another worker might finish. Completed same-UUID replay still takes precedence over fresh
   answer validation and does not re-run the provider.
   Admission performs local/DB validation only. Do not call OpenRouter or SDU while holding its
   transaction/claim lock. Free-text interpretation needing a model happens after admission,
   against the validated pending-state snapshot, within the new turn's normal execution budget.

6. **Handle structured and text answers on the server.** Existing structured answer validation
   checks question ID, enabled IDs, single/multi mode, optionality and custom-text permission.
   Reuse it, then apply the typed option mapping. A message-only turn can express an answer,
   cancellation or a new task; classify that meaning against the active question and validate
   extracted values before state change. Do not force “actually show sections” into a course
   answer. Ambiguous text asks a targeted clarification; it does not choose the first option.
   Where `allow_other=false`, text may select a uniquely identifiable enabled option, but cannot
   introduce a custom value. If selected values and custom text conflict, clarify rather than
   silently choose a precedence. Keep localized meaning in the sanitized model context.

7. **Check draft changes before consuming the answer.** Compare the saved pending
   `observed_draft_revision` with the currently owned draft. Revalidate current course/section
   existence and active choices. If a change invalidates the question/task, return existing
   conflict-style recovery and require a fresh task/navigation; do not attach an old answer to
   newly edited courses. A message-only new task/cancel may discard the old pending state and
   rebuild from the current draft. A completed retry must still replay its original result,
   even when the draft has changed afterward.

8. **Resume with a correctly matched native tool result.** Rebuild a minimal safe request
   context from typed state and fresh server values, append the stored native assistant
   `ask_question` call, then the answer result with the exact matching call ID. The proposed
   answer-result type has a safe outcome (`answered`, `cancelled` or `superseded`) and bounded
   accepted values; this outcome is not a fifth `ToolStatus`. Validate it internally rather
   than pretend today's `AskQuestionOutput(question=...)` already describes a human answer.
   Count all model/tool work in the new HTTP request's budgets from Step 02. Long waits do not
   retain old provider sockets or processing leases.

9. **Implement cancel/switch/manual overrides.** A cancellation completes normally with no
   pending question or automatic draft write. A new intent closes the old pending call with a
   safe superseded outcome and starts from validated current context. Existing manual actions
   `change_courses`, `change_preferences` and `run_tool` override pending native questions
   through their current server semantics. Store the resulting state so the old question is
   no longer active. An old button answer then receives `stale_question`.

10. **Integrate atomic save and request identity.** Save the visible question/result and typed
    continuation under the same accepted completion claim. Preserve account/data-source scope,
    deleted-chat fencing, latest-turn retry rules and expired worker rejection. `stored_input`
    has byte-compatible behavior for old payloads; do not change its defaults/serialization
    casually. A repeated UUID must represent the same message/action/tool/answer; changed input
    with that UUID remains a conflict. A new user answer uses a new UUID. Preserve `prepare`'s
    current preference rebasing when saved draft preferences differ from
    `context_draft_preferences`; keep any continuation snapshot consistent with the effective
    conversation preferences under the same completion. Do not create a second preference
    accumulator that silently disagrees with `ConversationState.apply`. Cancellation drops an
    unanswered proposal, while previously accepted conversation preferences remain valid unless
    the user explicitly clears them.

11. **Keep plan application separate.** Conversational references such as “second variant”
    resolve server-side to an owned, originating result and its observed draft revision. The
    agent may focus/show a candidate; the existing UI Apply operation performs the actual
    revision-checked update. Apply must submit the preview's original expected revision, not
    a refreshed current revision. Neither answering a question, choosing “second”, nor a
    preference delta saves a timetable. The existing update API cannot prove that arbitrary
    valid section IDs supplied with the current revision came from a proposal; that stronger
    provenance is deferred in Step 06. Do not claim that this release proves proposal origin.

## Native pause/resume example

Proposed behavior, with synthetic identifiers:

```text
Turn A, new request UUID
  user: "I want Friday free; build a timetable"
  model requests ask_question, native call ID = call_q1
  server validates options required/preferred and creates question ID = <32 hex chars>
  saved turn status = completed
  saved private phase = waiting_for_answer
  public result.question = the current card
  processing claim is released; stream closes

History reload
  decode saved wrapper; return normal public response
  no OpenRouter call, no SDU read, no new question ID

Turn B, a different request UUID and current conversation revision
  answer.question_id = saved question ID
  answer.selected = ["required"]
  server validates question, current draft revision and option mapping
  role assistant: stored call_q1 + ask_question arguments
  role tool: tool_call_id=call_q1, accepted answer outcome/values
  model may now call build_timetable with the validated hard free-day preference
  result previews candidates; saved draft remains unchanged
```

If the user instead says “Cancel, show groups for INF101”, close/supersede the question and
process the new supported request from server-validated course context. Do not record the word
“Cancel” as a selected course or leave the old question active.

## Edge cases and required outcomes

| Case | Required outcome |
|---|---|
| Button answer after reload | Same saved question ID is accepted once; correct continuation. |
| Two tabs answer the same question | Atomic admission has one winner; loser reloads, no duplicated execution. |
| Duplicate completed request UUID | Replay same visible result and question ID; no model or tool calls. |
| Same UUID with changed answer/tool/action | Conflict; do not overwrite previous result/state. |
| Unknown or disabled selected value | Validation failure before admission; no revision or claim change. |
| Old question answered after another completed question/action | `stale_question`; no model/tool execution. |
| Draft changed while question was open | Revalidate or require fresh question; never silently consume old selection. |
| Free text “actually no free-day preference” | Validated clear delta, not missing value that accidentally preserves Friday. |
| User claims “I passed INF101” | Never change transcript/eligibility truth; request existing authoritative check if relevant. |
| Worker crashes/disconnects during execution | Existing interrupted/expired-claim recovery; no separate human-wait lease. |
| Chat deleted before worker completion | Late completion fenced; do not recreate chat or persist state outside ownership scope. |
| Unknown stored continuation version | History remains readable if response valid; execution requires safe reset/recovery. |

## Meaningful checks and acceptance mapping

Extend actual tests and add a proposed focused codec test file only where useful:

- `backend/tests/repositories/test_assistant_conversations.py`: atomic admission, completion
  races, stale-answer no-admission, expired claims, deleted chats and completed replay.
- `backend/tests/api/test_assistant_conversations.py`: private history, old/new result parsing,
  reload, UUID conflicts and forged client context rejection.
- `backend/tests/api/test_assistant_guided.py` and `test_assistant_tools.py`: legacy questions,
  manual override, structured choices, same request identity and no saved-plan mutation.
- `backend/app/ai/evals/test_guided_assistant.py`, `test_interactive_tools.py`,
  `test_persistent_context.py`, `test_preferences.py`: pause/resume, text/buttons/cancel,
  intent switch, target and preference clear semantics.
- Proposed `backend/tests/ai/test_assistant_state_codec.py`: raw legacy result, known/unknown
  wrapper/state version, malformed state and public/private field separation.

```bash
pytest tests/repositories/test_assistant_conversations.py tests/api/test_assistant_conversations.py tests/api/test_assistant_guided.py tests/api/test_assistant_tools.py
pytest app/ai/evals -m "not live_llm"
```

Map to AA-03/04/05/06/09/10/11/13/15/18/20/21 in the
[acceptance matrix](05-validation-and-handoff.md#acceptance-matrix). State/replay tests are
behavioral: a fake provider configured to raise if called proves history/replay do not execute
the model. Check unchanged draft revision/content after every agent/question turn.

## Exit, handoff and stop conditions

Exit when old guided history still loads, native questions survive reload, both input modes
resume correctly, cancel/switch/manual actions invalidate old questions, stale/invalid answers
do not create claims, and same-ID retries replay without calls. Confirm no SQL model/table
changes, no reasoning storage, no public leak of internal continuation and no implicit draft
save. Handoff exact implemented state/codec/version/recovery rules to Step 04/05.

Stop expanding scope if an arbitrary frontend-supplied state object, new durable workflow
aggregate, private reasoning storage, new academic-data source or autonomous saved-plan mutation
appears necessary. Describe the actual unmet scenario and retain the existing safe flow until a
separate design decision is made.
