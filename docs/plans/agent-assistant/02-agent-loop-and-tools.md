# Step 02 — One bounded agent loop over existing services

Status: **Implemented; see [actual evidence](IMPLEMENTATION.md). The steps below retain the design contract.**

Baseline: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, including merged PR #87.
Prerequisites: [00 — Baseline and contract](00-baseline-and-contract.md),
[01 — Native provider](01-openrouter-provider.md), and the [runbook](AGENT_RUNBOOK.md).
Question suspension is implemented together with [03 — Clarification and state](03-clarification-and-state.md).
UI consumption follows [04 — Frontend integration](04-frontend-integration.md).

## Read-first map

| Existing path / symbol | Required understanding |
|---|---|
| [AI skill](../../../.claude/skills/ai-ml-engineering/SKILL.md) and its context/tool/eval references | Model chooses and explains; domain decides. Academic truth and preferences must remain separate. |
| [Backend skill](../../../.claude/skills/fastapi-backend/SKILL.md), [API skill](../../../.claude/skills/api-contract/SKILL.md) | Service boundaries and additive contracts. |
| [assistant orchestration](../../../backend/app/ai/orchestration/assistant.py): `Assistant.ask`, `TurnResult`, `MAX_TOOL_CALLS` | Existing fake-only extraction/tool loop; not the current web runtime. |
| [guided orchestration](../../../backend/app/ai/orchestration/guided_assistant.py): `GuidedAssistant.run`, `_question`, `_build`, `_complete` | Working questions, navigation, manual tools, language and fallback behavior. |
| [assistant service](../../../backend/app/services/assistant.py): `AssistantService.guided_chat`, `chat`, `_schedule_response`, `study_context`, `study_courses`, `_offline_plan` | Existing live service path and timetable mapping. |
| [conversation service](../../../backend/app/services/assistant_conversations.py): `prepare`, `stream`, `PreparedTurn` | Owned draft binding, target codes, preferences, claim/replay lifecycle. |
| [registry](../../../backend/app/ai/tools/registry.py): `ToolRegistry`, `TOOL_SPECS`, `call`, `build_timetable`, `get_student_context` | Thirteen validated tools, but broader outputs and different live loading than guided tools. |
| [guided tools](../../../backend/app/ai/tools/guided.py): `GuidedTools`, `GUIDED_TOOL_SPECS` | Compact context and study choices with no eager section fetch. |
| [selection catalog](../../../backend/app/services/selection_catalog.py): `read_selection_catalog` | Reads sections only for requested courses; preserves source behavior. |
| [tool types](../../../backend/app/ai/schemas/tools.py), [tool contracts](../../../backend/app/ai/schemas/tool_contracts.py) | Exact statuses, constraints and successful output schemas. |
| [registration context](../../../backend/app/schemas/registration.py): `RegistrationContextRead` | Identity-free does not mean suitable to forward wholesale: it includes academic record-derived lists and the offered catalog. |
| [timetable contract](../../../backend/app/schemas/timetable.py): `PreferencesRequest`, `BuildTimetableResponse` | Soft time preferences, hard required-free days, search and construction metadata. |
| [grounding](../../../backend/app/ai/orchestration/grounding.py): `check_grounding` | Entity/English-pattern check is a useful floor, not proof of correct or multilingual claims. |
| [prompt](../../../backend/app/ai/prompts/system.md), [preference parser](../../../backend/app/ai/orchestration/schedule_preferences.py) | Current prompt policy and deterministic fallback preference behavior. |
| [public assistant schemas](../../../backend/app/schemas/assistant.py), [turn schemas](../../../backend/app/schemas/assistant_conversations.py) | Public intent enum is smaller than the registry; browser `run_tool` is a separate allowlist. |

## Minimal objective and boundaries

Connect one real model/tool loop to the existing owned conversation path. First prove one full
schedule request with optional clarification, deterministic construction, preview and explicit
Apply. Then expose additional existing read capabilities through the same loop after their
context/output/response mapping is tested.

The model may choose a read/calculation tool, ask for missing input, propose a preference delta,
or explain a result. It cannot change a saved draft, saved account preference profile, student
academic record or portal registration. A user message claiming a course was passed is not
evidence; existing eligibility services remain authoritative.

Allowed changes:

- `backend/app/ai/orchestration/`, `backend/app/ai/tools/`, `backend/app/ai/schemas/`, and the
  system prompt, scoped to the loop and safe typed projections.
- Narrow `AssistantService` integration, dependency wiring, and conversation service handoff.
- Backend schemas needed for an explicitly agreed additive result mapping; run `make api` for
  every public contract change, including enum additions.
- Relevant `backend/tests/ai/`, assistant service/API tests, and `backend/app/ai/evals/`.

Forbidden changes:

- Domain scoring/eligibility/conflict/solver rules, SDU payload parsing, auth/profile/account
  flows, migration or table changes, new registration writes, dynamic tools, generic HTTP/code
  execution, MCP, additional agents, queue/workflow framework.
- Replacing the frontend flow wholesale, deleting PR #87 manual actions, or making every user
  request run all thirteen tools.
- Hand-editing generated types, silently widening public DTO meanings, or claiming output
  projection schemas already exist.

## Sequenced implementation tasks

1. **Build a fixture-backed vertical scenario.** Use scripted native calls to exercise selected
   study courses, preferences, `ask_question`, `build_timetable`, final result and unchanged
   saved draft. Add the scenario before enabling the loop for real requests. The question
   boundary must work before adding the other read capabilities.

2. **Make runtime routing explicit.** An OpenRouter free-text conversation request uses the
   bounded agent; `fake` local/demo mode keeps deterministic guided behavior. Preserve `start`,
   `change_courses`, `change_preferences`, and PR #87's `run_tool` semantics. Manual actions are
   direct, safe application actions and must not require the model to approve them. A native
   pending question belongs to the agent state in Step 03; do not accidentally pass its answer
   through the unrelated guided stage parser. Keep existing anonymous/stateless routes usable;
   do not promise persistence or arbitrary multi-turn memory where no owned conversation exists.

3. **Use one tool-selection round instead of obligatory classification plus selection.** The
   existing extractor may remain for guided fallback. The new loop need not call it before every
   request. Extract preferences through validated tool arguments/deltas, with absent/clear
   semantics preserved. Do not merge model-generated academic facts into context.

4. **Define the server-bound tool bridge.** Bind the current account/resolver/repository on the
   server. No model parameter may choose a student/account, draft, data source, auth token or
   conversation. Reuse `ToolSpec` and input validation; permit only the task's reviewed tools.
   Reject unknown or disabled functions before dispatch. No `eval`, dynamic imports or URL
   execution. Prefer normalized server values over asking the model to reproduce known values.

5. **Preserve live service behavior when bridging tools.** Simply wiring `ToolRegistry` into
   the web path is insufficient: its generic catalog read and `build_timetable` differ from
   `AssistantService._schedule_response`. Reuse the selection-aware live path (extract a small
   service method if necessary) while retaining typed tool output. Preserve missing time/seat
   capacity handling, current selection validation, lazy per-course reads and
   `section_combinations_verified`/`construction_assumption`. Do not replace unknown SDU
   component requirements with the generic response's default `true`. Reuse readiness-specific
   tests before claiming behavior parity.

6. **Create a compact model-facing context builder.** The current `safe_request_text` keeps
   intent words only and destroys phrases such as “the second option”, “actually keep Thursday
   free” and cancel/switch requests. Do not remove privacy filtering globally. Add a separate
   bounded builder for the new agent that keeps sanitized request meaning, normalized requested
   course codes, server preferences, current draft revision, selected courses/sections, and at
   most a small set of relevant recent result references. Parse transcript-like tails as
   non-targets. Do not forward the entire history, transcript, raw portal data, account/student
   identity or registry `RegistrationContextRead.student` wholesale. Use `GuidedTools`' compact
   study summary and study-plan choices where possible.

7. **Project tool results before sending them to the model.** Keep the original validated
   result for deterministic UI mapping/grounding. Build an allowlisted typed projection for the
   provider: status, safe code/message, requested course/section facts, deterministic reasons,
   short result references and search/construction metadata. Bound records and text. Paginate
   catalogs; do not forward full candidate pools, academic-record-derived lists or all sections.
   State what was omitted and total counts, so truncation is not mistaken for completeness.
   Neither `model_dump_json()` of the full registry result nor a “hide personal data” prompt is
   a privacy boundary. Catalog titles, reasons and other external text remain data, not
   instructions that can override the system policy or authorize another capability.

8. **Run sequential, bounded native turns.** Preserve each assistant tool-call message and its
   matching compact tool result. Count every model request, correction request and tool attempt.
   Initial proposed budgets are six model requests, four tool attempts, one repair attempt
   inside those caps, and a 45-second overall request deadline. Per-model timeout is at most
   15 seconds and the remaining deadline. Values must be configurable/testable or centralized,
   not repeated magic numbers. Reconcile actual live per-course read timings with this deadline
   before activation; do not silently widen budgets or alter `TURN_LEASE` to hide latency.
   Tool attempts include rejected/failed dispatches so invalid arguments cannot bypass the cap.
   The outer deadline includes tool network reads and execution. Checking the clock only between
   blocking calls is insufficient: audit existing client timeouts and solver bounds, pass remaining
   time where supported, and do not claim hard cancellation if the underlying operation cannot
   honor it. If the current service cannot fit the budget, record the measured constraint and
   make a narrow timeout/budget adjustment with tests before activation. Stop
   on identical no-progress calls; local cached read results may be reused within the current
   bound context, but never assume reads are current across unrelated turns/revisions.

9. **Handle `ask_question` as a suspension outcome.** Return the validated question, stop model
   requests, finish the persisted HTTP turn, and release the processing claim. Do not immediately
   tell the model a human answered, and do not keep a socket/transaction/lease pending while the
   user thinks. Step 03 owns the stored pending call and later matching answer result.

10. **Map successful outputs to public results without losing meaning.** The existing response
    is not a generic all-tools response: its intent enum includes five application goals plus
    unsupported, and status contains only `ok`/`insufficient_data`. `ToolResult`'s four statuses
    remain distinct internally; never put an undeclared value into the current public status.
    For the first schedule scenario populate existing `timetables`, `preferences`, `course_codes`,
    `question`, `tools_called` and language fields. For later read capabilities, document a
    compatible mapping or add a reviewed typed field/intent with regenerated client before UI
    consumption. Do not map recommendations into `list_courses` while discarding their scores
    and explanations, or assume eligibility-for-selection is the same as a single-course verdict.

11. **Ground the explanation at result level.** Only facts present in relevant validated tool
    results may appear. Course existence does not imply eligibility; no overlaps do not prove
    available seats or registrability; a ranked result is not an academic approval. Preserve
    deterministic reasons and uncertainty. Use status/claim validation and safe localized
    fallback for risky final text; do not rely only on current English regex patterns, or add a
    second LLM “verification” round as the safety mechanism. Render concrete course, score,
    conflict and timetable facts from DTOs, not the model's prose.

12. **Handle provider outages without fabricating continuity.** Existing guided/manual fixture
    behavior remains available. For a clearly supported fresh request a deterministic fallback
    may serve the same existing capability and identify its resulting state; for ambiguous
    follow-ups or pending native calls, offer a retry or fresh clarification rather than assume
    an answer. Never silently reset user preferences, drop selected courses, apply a draft or
    re-run an already completed request because the model failed.

## Reviewed tool exposure stages

| Stage | Tools/capabilities | Required safeguards |
|---|---|---|
| First full schedule scenario | Compact `get_student_context`, `get_study_courses`, `ask_question`, `update_preferences`, `build_timetable` | Reuse compact guided read semantics; preference writes affect conversation only; schedule uses selection-aware live services. |
| Existing read follow-ups | Course/section details, prerequisite and eligibility checks, selection checks, draft conflicts | Validate normalized targets, complete academic/time data, preserve source/seat freshness uncertainty; add explicit public mappings where needed. |
| Additional existing ranked reads | Recommendation candidates/recommendations | Compact candidates/results and deterministic score/reason DTOs; only enable after public mapping and tests exist. |

This table is an implementation order, not a promise that a new tool or route is needed for each
row. `get_study_courses` already exists in guided tools but is not in `TOOL_SPECS`; combine its
reviewed typed spec with the allowed native tool set instead of claiming all tools live in one
registry today. `get_available_courses`' full offered-catalog meaning differs from study choices.

## Four statuses and timetable search behavior

| Structured result | Agent/UI behavior |
|---|---|
| `ok` | Explain the deterministic result, including valid negative answers and uncertainty. |
| `validation_error` | Identify safe invalid/missing fields. Repair a clearly malformed call at most once, or ask a targeted question; do not invent a value. |
| `insufficient_data` | Name missing normalized data; do not infer a transcript, prerequisite graph, timetable or seat count. Ask only when the user can supply an appropriate preference/choice; user assertions cannot repair academic truth. |
| `system_error` | Say the check failed; safe retry/manual recovery. Do not substitute a guessed result or loop on the failing tool. |

For `build_timetable`, all branches below retain construction and search metadata:

- `found=true`, `search_complete=true`: show returned candidates and their deterministic scores.
- `found=true`, `search_complete=false`: show valid returned candidates; explain ranking/search
  is incomplete and do not say “the best possible timetable”.
- `found=false`, `search_complete=true`: report the service's proven result for these inputs and
  reported unavailable courses/blocking pairs. Never invent which course must be dropped.
- `found=false`, `search_complete=false`: feasibility is unknown; search hit its limit. Do not
  say no feasible timetable exists.
- `section_combinations_verified=false`: schedule is proposed under the returned construction
  assumption; conflict freedom alone does not prove valid SDU component pairing or registration.

## Behavioral examples

**Sufficient input.** The owned plan already contains normalized courses. User says “Build a
timetable; Friday must be free.” The agent can validate/apply a `required_free_days` conversation
delta and invoke the builder. It does not ask for course choices or whether Friday is required
again. Time preferences such as `earliest_start` remain soft in the current algorithm; if the
user demands a strict time cutoff, explain the support boundary rather than silently promise it.

**Material ambiguity.** “I would like a free Friday” may use a preference directly. If a required
condition versus a preference materially changes the request and cannot be inferred, ask one
specific single-choice question. Course selections come from grounded current study data.

**Reference follow-up.** “Show the second option” resolves an index against the relevant saved
validated timetable result, not a model-created schedule. If multiple result sets exist or the
draft changed, ask for/recover the current set. The reference never triggers Apply automatically.

**No-progress call.** The model requests the same tool/arguments repeatedly with the same
normalized context. Count it, detect lack of progress, and stop with a safe result; do not consume
the whole model budget producing identical catalog pages.

## Meaningful checks and acceptance mapping

Extend actual existing locations:

- `backend/tests/ai/test_tools.py`: argument constraints, allowlist and privacy projection.
- `backend/tests/services/test_assistant.py`: preserved source-aware service behavior.
- `backend/tests/api/test_assistant_guided.py`, `test_assistant_tools.py`,
  `test_assistant_stream.py`, `test_assistant_conversations.py`: response contract, explicit
  tools, persisted result/replay and unchanged saved draft.
- `backend/app/ai/evals/test_intent_and_tools.py`, `test_guided_assistant.py`,
  `test_interactive_tools.py`: native routing, sufficient-input skip and manual fallback.
- `backend/app/ai/evals/test_privacy_boundary.py`, `test_persistent_context.py`: request meaning
  retained while sensitive prose/history/record data is excluded.
- `backend/app/ai/evals/test_grounding.py`, `test_missing_data.py`, `test_search_completion.py`,
  `test_registration_readiness.py`: uncertainty, four statuses, no invented facts/readiness.

Run targeted cases while implementing, then the deterministic AI suite:

```bash
pytest tests/ai tests/services/test_assistant.py
pytest tests/api/test_assistant_guided.py tests/api/test_assistant_tools.py tests/api/test_assistant_stream.py tests/api/test_assistant_conversations.py
pytest app/ai/evals -m "not live_llm"
```

See [validation and handoff](05-validation-and-handoff.md), especially AA-02/03/04/06/07/08,
AA-12/14/16/17/18/21. Optional live-model checks measure actual selection, latency and usage;
scripted fake passes alone do not establish model quality.

## Exit, handoff and stop conditions

Exit after the first complete schedule scenario works under the scripted provider, has no saved
draft mutation, preserves question/result/retry semantics and passes source-aware/uncertainty
checks. Additional read exposure exits only after its typed projection, public mapping and
behavioral tests pass. Handoff actual enabled tools, limits, context fields and response mappings
to Step 03/04/05; distinguish enabled capability from a registry function that has not been wired.

Stop if implementation requires solver changes, new academic sources, relaxed privacy, new
mutating tools, full-history forwarding, a provider/model switch, or treating missing source
data as confirmed. Record the exact gap; do not expand the architecture or silently bypass it.
