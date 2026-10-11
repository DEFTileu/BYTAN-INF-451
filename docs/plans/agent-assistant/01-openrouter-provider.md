# Step 01 — Native OpenRouter tool-calling provider

Status: **Implemented; see [actual evidence](IMPLEMENTATION.md). The steps below retain the design contract.**

Baseline: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, including merged PR #87.
Read [00 — Baseline and contract](00-baseline-and-contract.md) and the
[agent runbook](AGENT_RUNBOOK.md) first. Continue with
[02 — Agent loop and tools](02-agent-loop-and-tools.md).

## Prerequisites and read-first map

Read the files before editing. A path in this table is an existing file, unless explicitly
described as a proposed new test.

| File / symbol | Why it must be read |
|---|---|
| [CLAUDE.md](../../../CLAUDE.md), [AGENTS.md](../../../AGENTS.md) | Architecture, privacy, branch and independent-review rules. |
| [AI skill](../../../.claude/skills/ai-ml-engineering/SKILL.md), its `context-engineering.md`, `tool-calling.md`, `structured-output.md`, `evals.md`, `observability.md` | Provider isolation, compact context, four tool statuses and evaluation policy. |
| [Backend skill](../../../.claude/skills/fastapi-backend/SKILL.md), [API skill](../../../.claude/skills/api-contract/SKILL.md) | Layering and generated-client obligations. |
| [provider.py](../../../backend/app/ai/orchestration/provider.py): `ModelCall`, `ModelResponse`, `ModelProvider`, `ScriptedProvider`, `get_provider` | Current fake-provider boundary. `messages` only supports string dictionaries; response has no call ID. |
| [openrouter.py](../../../backend/app/ai/orchestration/openrouter.py): `OpenRouterPlanExtractor`, `safe_request_text`, `OPENROUTER_URL`, `DEFAULT_MODEL` | Existing direct HTTP integration classifies intent only. Do not describe it as an existing native provider. |
| [services dependency](../../../backend/app/api/dependencies/services.py): `get_assistant_service` | Current OpenRouter wiring creates the intent extractor, not `Assistant`'s provider. |
| [config.py](../../../backend/app/core/config.py): `Settings` | Existing `BYTAN_LLM_PROVIDER`, `BYTAN_LLM_MODEL`, secret key handling and validation. |
| [assistant.py](../../../backend/app/ai/orchestration/assistant.py): `Assistant.ask` | The offline loop currently appends a bare tool message without the matching assistant call or call ID. |
| [tool contracts](../../../backend/app/ai/schemas/tool_contracts.py), [registry](../../../backend/app/ai/tools/registry.py): `ToolSpec`, `TOOL_SPECS` | Existing typed function schemas. |
| [fake harness](../../../backend/app/ai/evals/harness.py), [eval fixtures](../../../backend/app/ai/evals/conftest.py) | Existing scripts use `ModelResponse(tool_name=...)`; preserve them through an explicit compatibility update. |
| [LLM config tests](../../../backend/tests/core/test_llm_config.py) | A provider typo or missing configured key must continue to fail clearly. |
| [privacy eval](../../../backend/app/ai/evals/test_privacy_boundary.py), [persistent-context eval](../../../backend/app/ai/evals/test_persistent_context.py) | Current extractor intentionally strips course identifiers; revised agent context needs a separate, equally explicit privacy boundary. |

Consult the official [OpenRouter tool-calling guide](https://openrouter.ai/docs/guides/features/tool-calling)
for wire format. It requires tools on continuation requests as well as the initial request.
Consult [OpenAI's function-calling guide](https://developers.openai.com/api/docs/guides/function-calling)
for the call/result association, without changing this project's provider or HTTP endpoint.
Keep the model configured in `Settings`; a plan is not authorization to select a different model.

## Minimal objective

Provide a real implementation of the existing provider boundary using our backend's `httpx`
integration with OpenRouter Chat Completions. A provider request may return one tool request or
final text. The application executes tools; OpenRouter does not execute BYTAN Python functions.

This step establishes transport and typed protocol behavior. Runtime selection and safe context
construction belong to Step 02. The adapter must not perform catalog reads, run tools, choose a
student, write drafts, store conversation history, or decide academic rules.

## Allowed and forbidden change areas

Allowed:

- `backend/app/ai/orchestration/provider.py` and `openrouter.py`.
- A small adjacent provider/protocol module if it improves typing; justify the new file.
- `backend/tests/ai/` for mocked HTTP/protocol tests; a proposed location is
  `backend/tests/ai/test_openrouter_provider.py`.
- Existing eval helpers/fixtures needed to represent call IDs correctly.
- Later, the narrow dependency wiring in Step 02; do not enable an unfinished agent here.

Forbidden in this step:

- Domain algorithms, database models/migrations, SDU adapters, runtime routes, frontend components,
  generated client files, provider/model changes, MCP, an agent SDK, a queue or workflow engine.
- Credentials in tests/logs; a synthetic key may appear only as a stub and must not be printed.
- Automatic HTTP retries that silently consume unbounded time or model cost.
- Sending arbitrary raw `messages` constructed by a caller that bypasses the context builder.
- Deleting the current extractor or privacy tests simply because the new agent uses another path.

## Sequenced implementation tasks

1. **Write transport contract tests before changing the provider.** Mock the HTTP client or use
   `httpx.MockTransport`; no network call is required. Cover a valid final response, a valid
   native call, continuation, malformed arguments, a missing ID, and provider failures.

2. **Extend the internal message representation explicitly.** The proposed types need to express
   user/system text, assistant text or native tool-call metadata, and a tool result with its
   matching `tool_call_id`. `List[Dict[str, str]]` cannot safely represent nested `tool_calls`.
   Use typed bounded records, not a new public HTTP DTO. Native call records must include a
   nonempty bounded ID, function name and parsed object arguments. These are proposed internal
   additions, not fields that already exist.

3. **Keep fake and real providers behind one interface.** `ScriptedProvider.calls` must still
   expose enough structure for assertions. Either update harness helpers to create deterministic
   call IDs or use a documented test-only conversion of legacy scripted calls. Never synthesize
   a missing ID on a real provider response: the resulting continuation would refer to a call
   the upstream never emitted.

4. **Serialize Chat Completions requests.** Wrap typed specs as `type: function` with the
   function's name, description and JSON Schema parameters. Include the same allowed tool set
   on each round. Set automatic tool choice and sequential execution policy when supported by
   the configured model. Keep server settings and a bounded output-token limit. Do not assume
   every provider/model supports `strict`, parallel-call controls, or the same schema features;
   verify actual capabilities before enabling those parameters.

5. **Parse the whole assistant message before executing anything.** Validate choice/message
   shape, completion/truncation state, call ID, name, object-shaped JSON arguments and duplicate
   IDs. Do not repair truncated JSON with regex or execute the first half of a partial call.
   Treat prose emitted beside a call as nonfinal; do not show academic claims before the tool
   runs. Keep native metadata required for the matching continuation, but do not store hidden
   reasoning, chain of thought, or raw vendor responses.

6. **Define the MVP single-call policy.** A request asks for one call at a time. If a provider
   unexpectedly returns multiple calls, reject that batch before any execution and return a
   bounded protocol failure or use one counted correction request. Do not execute one call and
   silently discard the remaining native calls. Parallel execution is outside the MVP.

7. **Make timeout/failure behavior explicit.** A call receives the request's remaining time
   budget. Per-model timeout must respect Step 02's configured cap and that remaining budget. Translate
   HTTP timeout, connection failure, rate limit, unsupported model parameters, invalid JSON,
   refusal and truncated completion into safe stable internal failure categories. Keep private
   upstream bodies and authorization headers out of user replies and logs. Runtime fallback is
   decided in Step 02, not hidden inside the adapter.

8. **Verify cost metadata without inventing it.** Preserve reported input/output token counts
   where available. Missing usage remains unknown; do not replace it with measured zero. Emit
   only safe timing/counter/status metadata. Do not add a telemetry platform for this step.

9. **Report configured-model capability evidence at handoff.** Offline protocol correctness is
   mandatory. A later opt-in live check verifies tool use with the deployment's configured model;
   it is not run by a documentation agent or made a mandatory paid CI gate. If compatibility
   cannot be established, expose the limitation rather than silently selecting another model.

## Concrete wire example

All course/section values below are synthetic examples. Actual values must come from normalized
server data. The example shows wire format, not a new browser API.

Initial request:

```json
{
  "model": "<configured BYTAN_LLM_MODEL>",
  "messages": [
    {"role": "system", "content": "<versioned tool policy>"},
    {"role": "user", "content": "<sanitized request and compact application context>"}
  ],
  "tools": [{
    "type": "function",
    "function": {
      "name": "build_timetable",
      "description": "<existing grounded tool description>",
      "parameters": "<serialized Pydantic JSON Schema object>"
    }
  }],
  "tool_choice": "auto"
}
```

`parameters` is shown as a placeholder for readability; the real payload contains an object,
not a string. A model response contains:

```json
{
  "role": "assistant",
  "content": null,
  "tool_calls": [{
    "id": "call_schedule_1",
    "type": "function",
    "function": {
      "name": "build_timetable",
      "arguments": "{\"course_codes\":[\"INF101\",\"INF102\"],\"limit\":3}"
    }
  }]
}
```

After server execution, the next request retains that assistant message and appends:

```json
{
  "role": "tool",
  "tool_call_id": "call_schedule_1",
  "content": "{\"status\":\"ok\",\"tool\":\"build_timetable\",\"data\":{\"found\":true,\"search_complete\":true,\"search_limit_reached\":false,\"variants\":[\"<compact grounded variants>\"]}}"
}
```

`variants` above is a **proposed model-facing projection**, not the current
`BuildTimetableResponse` field; Step 02 defines a typed projection while retaining the full UI
result under its existing `timetables` field. Never manufacture a role `tool` message without
the preceding assistant call and matching ID. Never turn a browser request UUID into a native
call ID; they solve different identity problems.

## Edge-case decisions

| Case | Required behavior |
|---|---|
| Final text without tools | Return text for grounding/final-result mapping in Step 02; provider does not authorize its facts. |
| Tool call has missing/duplicate ID | No execution; safe protocol failure or one counted correction. |
| Arguments are JSON list/string/null | Reject as invalid call arguments; tools require objects. |
| Call includes unknown tool | Pass a validated name to the allowlisted dispatcher; no dynamic imports/eval. |
| Provider emits two native calls | No partial execution; use the defined single-call policy. |
| Truncated completion or partial JSON | No execution and no user-visible partial answer. |
| Provider sends content beside tool call | Treat content as nonfinal; never display an unverified verdict. |
| Model requires hidden reasoning replay | Stop and establish a compatible documented mode; do not store reasoning to make it work. |
| Configured provider is `fake` | Preserve runnable deterministic demo and scripted test injection; do not instantiate an empty scripted provider as a production planner. |

## Meaningful checks and acceptance mapping

Run from `backend/` with the repository's configured environment:

```bash
pytest tests/ai/test_openrouter_provider.py tests/core/test_llm_config.py
pytest app/ai/evals -m "not live_llm"
ruff check app/ai/orchestration tests/ai app/ai/evals
ruff format --check app/ai/orchestration tests/ai app/ai/evals
```

The first test file is proposed and must be created by the implementation agent. Existing
deterministic evals must still run; do not claim a new test path already exists.

- AA-01: assert exact assistant-call/tool-result ID association and tools on every continuation.
- AA-17: assert sent bodies and exception/log surfaces contain no credentials or student identity.
- AA-11: exercise timeout, 429, unsupported parameters and malformed response with mocked HTTP.
- AA-12: assert correction/retry calls consume the same explicit request budget.

See the full [acceptance matrix](05-validation-and-handoff.md#acceptance-matrix).

## Exit, handoff and stop conditions

Exit when mocked native round trips pass, fake evals remain usable, malformed responses execute
nothing, the configured model remains unchanged and public routes still behave as before.
Handoff the internal message/call types, transport failure categories and capability assumptions
to Step 02. Include actual test commands/results, not the document's planned expectations.

Stop expanding scope if a different provider, model migration, required reasoning storage,
framework, new public endpoint, new persisted aggregate, or domain-rule change seems necessary.
Record the concrete blocker in the implementation handoff and seek a separate decision. A known
unsupported model parameter is not justification to rewrite the assistant architecture.
