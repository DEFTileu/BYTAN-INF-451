# Step 00 — Baseline, scope and behavior contract

Status: **Planning baseline. Run the preflight again before any implementation.**

Read the [overview](README.md) and [agent runbook](AGENT_RUNBOOK.md). The source snapshot is
`786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, including merged PR #87. This document distinguishes
existing behavior from planned work so an implementation agent does not recreate infrastructure
or mistake the test harness for the production path.

## 1. Assignment contract

The user asked for a conversational course-planning agent with website interaction and tools
executed inside BYTAN's backend through OpenRouter API. The user subsequently assigned implementation of Steps 01–05 in one PR.
This package alone is not an instruction to implement on discovery.

The first implementation assignment should cover one complete schedule scenario. After it passes,
additional already-supported read/check capabilities can use the same connection. Each exposed
tool must have a safe model projection and an explicit response/UI mapping first.

No Jira key was supplied. Follow the direct-request workflow and do not infer or change board
state. Read the relevant role instructions in [AGENTS.md](../../../AGENTS.md); one owner edits
each file at a time.

## 2. Preflight before editing

From the actual intended checkout, inspect:

```bash
git status --short --branch
git rev-parse HEAD
git branch --show-current
git remote -v
```

Record the base SHA and existing changes. If using a later `main`, compare the assistant-related
paths against the audited SHA. Preserve any unrelated local changes; use a clean task checkout
and `codex/` branch following the repository workflow. Do not reset, clean, stash, switch away
from, or commit another task's uncommitted work as a shortcut.

Verify that PR #87's manual actions, request identity and result UI exist in the chosen baseline.
If a feature is already present under a different name, reuse it and update the step mapping.
Only genuine incompatibilities or changed product decisions require clarification; routine
implementation choices remain the assigned engineer's responsibility.

## 3. Existing source map

| Area | Current source | Verified meaning |
|---|---|---|
| Live assistant entry | [assistant service](../../../backend/app/services/assistant.py), `guided_chat`; [dependencies](../../../backend/app/api/dependencies/services.py) | Web requests use the guided service and an optional intent extractor. |
| Current model call | [OpenRouterPlanExtractor](../../../backend/app/ai/orchestration/openrouter.py) | Classifies sanitized intent; it is not a native tool-calling provider. |
| Offline agent loop | [Assistant.ask](../../../backend/app/ai/orchestration/assistant.py), [provider interface](../../../backend/app/ai/orchestration/provider.py) | Fake-provider loop exists; native call IDs/messages and production integration are missing. |
| Tool definitions | [registry](../../../backend/app/ai/tools/registry.py), [contracts](../../../backend/app/ai/schemas/tool_contracts.py) | Thirteen typed tools and four internal statuses exist. |
| Compact guided tools | [guided tools](../../../backend/app/ai/tools/guided.py) | Existing small student context and study-course choices can inform model projections. |
| Live catalog selection | [selection_catalog.py](../../../backend/app/services/selection_catalog.py) | Selection-specific reads differ from the generic registry's full-catalog path. |
| Questions | [question schemas](../../../backend/app/schemas/assistant_questions.py), [question service](../../../backend/app/services/assistant_questions.py) | Shape validation and question IDs exist; stages are currently goal/courses/preferences. |
| Conversation orchestration | [conversation service](../../../backend/app/services/assistant_conversations.py) | Owned plan/context, validation, admission, stream, finish and replay are already coordinated. |
| Persistence | [conversation models](../../../backend/app/models/assistant_conversation.py), [repository](../../../backend/app/repositories/assistant_conversations.py) | Turns already store JSON results, UUID identity, draft revision and fenced worker claims. |
| Public result | [assistant schemas](../../../backend/app/schemas/assistant.py), [conversation schemas](../../../backend/app/schemas/assistant_conversations.py) | Existing DTO readers must remain compatible when internal state is added. |
| Website | [question card](../../../frontend/src/features/assistant/AssistantQuestionCard.tsx), [assistant page](../../../frontend/src/pages/RegistrationAssistantPage.tsx) | Cards, structured results, canvas and explicit Apply are already connected. |
| Draft persistence | [draft service](../../../backend/app/services/assistant_drafts.py), [draft repository](../../../backend/app/repositories/assistant_drafts.py) | Server validates updates and atomically checks revisions. |
| Behavior documentation | [assistant chats](../../assistant-chats.md) | Describes current history, direct tools, streaming and retry semantics; update it when implementation changes them. |

Read definitions, callers and affected tests. A file name alone is not evidence that its behavior
can be substituted into a different data-source path.

## 4. Existing tools and safe exposure

The audited registry contains `ask_question`, `get_student_context`, `get_available_courses`,
`get_course_details`, `get_prerequisites`, `check_eligibility`, `check_selection`,
`explain_locked_course`, `get_recommendation_candidates`, `recommend_courses`, `detect_conflicts`,
`build_timetable` and `update_preferences`.

This list is an inventory, not an instruction to expose all thirteen immediately. In particular:

- Generic context output includes more academic/catalog data than the model needs. Use a typed,
  bounded projection; do not forward a whole result just because it is normalized.
- Generic timetable execution and live web execution have different section-loading and
  completeness handling. Preserve the live behavior described in Step 02.
- `ask_question` currently returns a created question as an ordinary registry result. The agent
  loop still needs suspension and continuation from Step 03.
- `update_preferences` may update conversational preferences in this plan. Saving account
  preferences or a draft still goes through the explicit existing user action.
- Browser `run_tool` names and model tool names are separate allowlists. PR #87 exposes
  `list_courses`, `list_sections`, `check_eligibility`, `build_timetable` and `check_draft` as
  direct browser actions. Preserve that contract and map through existing services.

## 5. Product boundaries the model must honor

| User intent | Supported behavior for this release |
|---|---|
| Build a schedule for selected courses | Call the existing service using validated course selection and preferences. |
| Prefer a free Friday | Use `preferred_free_days`; rank feasible schedules without promising a hard exclusion. |
| Require a free Friday | Use `required_free_days`; respect the hard constraint and explain the actual service result. |
| Prefer later starts or earlier finishes | Existing `earliest_start` / `latest_end` are soft preferences. Explain that meaning; do not silently promise a hard time cutoff. |
| Ambiguous free-day request | Ask whether the day must be free when the distinction affects the task and is not already resolved in context. |
| Fully specified request | Execute without asking for information already known. |
| “The second variant” | Resolve only against a preserved, ordered, current result from this conversation. Never guess IDs. |
| “I passed this prerequisite” | Treat as a user statement; obtain academic evidence from existing services before a verdict. |
| No feasible result with complete search | Explain the actual service outcome; ask about changing constraints if appropriate. |
| Search stopped at a limit | State that the search is incomplete. Do not claim proven impossibility. |
| Missing timetable/capacity/prerequisite data | Preserve explicit unknown/incomplete metadata and give a supported next action. |
| “Replace this practice and keep everything else fixed” | Explain the unsupported constraint; see Step 06. Do not rebuild everything and claim only one section changed. |
| Save a suggested variant | Explicit Apply through the existing server validation/revision path. |
| Register with the university portal | Unsupported; BYTAN never submits registration. |

The source of hard/soft semantics is
[PreferencesRequest](../../../backend/app/schemas/timetable.py). Neither a prompt nor a UI
label may redefine that contract. No new academic limit, scoring weight or eligibility rule is
part of this plan.

## 6. Flow invariants

1. Authentication, account ownership and data-source mode are established by the server. The
   model does not select an account or accept client snapshots as authoritative state.
2. Conversation tools propose and compute. They do not persist a selected schedule automatically.
3. Question options that represent courses/sections refer to validated service data. Model text
   cannot create catalog entities. Generic preference choices use a bounded approved schema.
4. Browser request UUID, conversation revision, draft revision, question ID and native call ID
   have different purposes. They are never substituted for one another.
5. A completed same-request retry returns the saved response without another model/tool call.
6. Waiting for a human completes the current HTTP/processing turn. It does not hold a claim or
   stream open until the user answers. The next answer is a new admitted turn.
7. An old answer or old timetable cannot silently override a newer question or changed plan.
8. A disconnected browser can recover committed history; every worker completion is fenced.
9. Manual tool commands continue to work without model interpretation. Legacy stateless chat
   routes keep their documented contract until explicitly changed and tested.
10. Current model context is selected and sanitized; identity, credentials, raw portal responses
    and whole transcripts never enter model prompts or diagnostic output.
11. Model prose is not a source of course facts. Structured result cards use service output;
    explanations must be supported by relevant tool evidence, including unknowns and caveats.
12. Backend public schema changes regenerate OpenAPI and TypeScript in the same PR. Frontend
    code consumes those types and never implements eligibility or timetable rules.

## 7. Scope and compatibility gates

The MVP may change provider/message types, AI orchestration, safe tool projections, narrow service
wiring, question/state schemas and their codec, generated contracts, relevant UI consumers and
tests. Each step contains its narrower allowlist; the broad list here does not authorize changing
all these areas during every step.

The storage proposal is private, versioned continuation in the existing turn JSON, with a central
codec for legacy and new results. Its exact conceptual shape and every affected read/write path
are owned by Step 03. Do not add an untyped key that existing Pydantic readers will drop or reject.
Do not expose provider continuation in public DTOs merely because the browser already reads turns.

No new database table or migration is currently justified. If current source proves one is
necessary, document the concrete requirement and seek an explicit scope decision before adding
it. Runtime disablement must preserve history decoding; reverting to an older binary is not a
proven rollback for a changed stored JSON format.

Execution budgets and deadline semantics are owned by Step 02. They are operational limits,
not academic rules or measured latency promises. Verify that the service calls can honor them.

## 8. Step 00 handoff

Record the following in the implementation handoff, not as invented checkmarks in this plan:

- Actual branch, base and HEAD; material differences from the audited commit.
- Assigned step and allowed files; unrelated changes left untouched.
- The existing service path chosen for each initially exposed tool.
- Relevant acceptance IDs from [Step 05](05-validation-and-handoff.md#acceptance-matrix).
- Required public schema changes, if any, distinguished from private storage changes.
- Any source/plan mismatch, resolved implementation choice, or genuine scope blocker.

Exit when the assigned engineer can identify the correct live path, existing state/ownership
mechanisms and the minimum change. No implementation or test result is implied by this preflight.
