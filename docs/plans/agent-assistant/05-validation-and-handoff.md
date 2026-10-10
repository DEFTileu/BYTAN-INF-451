# Step 05 — Validate the whole flow and hand it over

Status: implementation plan, not a test-results report. Baseline:
`786f75b66cdff2e9732b104a7b3c23b3135b9ad3`, after PR #87.

This file defines stable acceptance IDs for the implementation described in
[the plan index](README.md). Keep these IDs stable when adding tests or reporting review evidence.
Planning documents do not prove that these scenarios already pass.

## 1. Read before validating

Read [CLAUDE.md](../../../CLAUDE.md), [AGENTS.md](../../../AGENTS.md),
[QA gate](../../../.claude/skills/qa-gate/SKILL.md),
[code review](../../../.claude/skills/code-review/SKILL.md),
[API contract](../../../.claude/skills/api-contract/SKILL.md),
[AI evals](../../../.claude/skills/ai-ml-engineering/evals.md), and
[the current eval README](../../../backend/app/ai/evals/README.md).

Read [Step 00](00-baseline-and-contract.md) for the actual baseline,
[Step 01](01-openrouter-provider.md) for the native provider protocol,
[Step 02](02-agent-loop-and-tools.md) for execution/grounding/budget behavior,
[Step 03](03-clarification-and-state.md) for saved continuation and revision behavior,
and [Step 04](04-frontend-integration.md) for UI expectations. Do not silently reinterpret a
proposed contract as an existing API.

Use normalized synthetic fixtures. No live SDU portal or private transcript is necessary for
deterministic acceptance. BYTAN never submits registration, including during a smoke check.

## 2. Separate the three model-test layers

| Layer | What it proves | What it does not prove |
|---|---|---|
| Mocked HTTP provider tests | Exact OpenRouter request/response parsing, native assistant/tool message order, matching call IDs, schema inclusion, safe errors and usage metadata | That a real model chooses the correct function |
| `ScriptedProvider` / deterministic orchestration evals | Our dispatch, argument validation, suspension/resume, context merging, grounding, bounded repair and loop termination | Real model tool choice, latency, token cost or robustness to wording |
| Optional real OpenRouter smoke | The configured model supports the tested protocol and handles a small set of actual prompts | Broad quality, production reliability or deterministic CI correctness |

A fake-provider eval can script the correct tool call; passing it must not be reported as proof
that the model learned to choose tools. A mocked HTTP test must inspect native protocol records;
merely asserting that a function was called does not test that protocol.

Live-model checks are opt-in, marked `live_llm`, and skipped unless explicitly enabled. They
must not become network-dependent PR gates. Default CI and deterministic commands must make no
paid model calls. New live tests also need an explicit opt-in guard so an ordinary unfiltered
`pytest` or `make backend-check` cannot spend tokens accidentally.

<a id="acceptance-matrix"></a>

## 3. Acceptance matrix

All expected facts below come from fixture services and tool outputs. Assert semantics, entity
sets, persisted state, call counts and revisions rather than an entire model-written sentence.
Use the same fixture setup to compare results before and after agent integration.

Evidence abbreviations: **P** mocked provider HTTP test; **E** deterministic AI eval;
**A** backend API/repository integration; **U** frontend test; **B** actual browser/manual check;
**L** optional real-model smoke. P/E/A/U are offline.

| ID | Scenario | Required result | Evidence |
|---|---|---|---|
| AA-01 | Native model response requests a timetable tool, then asks for another read tool or returns final text | Initial and continuation requests include the selected tools; preserve assistant `tool_calls`; each result uses the matching call ID; execute allowlisted handlers only; no orphan/reordered tool results | P, E |
| AA-02 | Student asks for a schedule with a materially ambiguous Friday requirement; repeat with an explicit mandatory Friday request | Ambiguous case asks one relevant clarification; explicit case proceeds without a redundant question; answers map to existing required/preferred Friday semantics; builder returns fixture-consistent alternatives; draft remains unchanged until Apply | E, A, U, B |
| AA-03 | Answer the same pending question by an option button, then in a separate fixture run by ordinary Russian text | Both resolve the same preference meaning; question ID/option values validated; no client-side intent parser or silent answer substitution | E, A, U; L supplements |
| AA-04 | "Show the second variant" after a saved result containing at least two alternatives | Resolve the originating stored result and its stable order; use that variant's actual section IDs; preview/reference alone does not apply it; ambiguous/stale reference triggers clarification/recompute | E, A, U |
| AA-05 | Answer an old, foreign, already invalidated, or forged question; select an unknown/disabled option | Safe validation/rejection, no tool execution from that invalid answer, no saved-plan mutation; valid later action still works | A, E, U |
| AA-06 | Manual draft edit while a question is open or after alternatives are returned; attempt stale Apply, including direct server submission with the preview's old expected revision | Old question/result cannot overwrite the new plan; server rejects the stale expected revision; saved plan remains intact; UI explains and offers recompute/reload. Current-revision arbitrary valid IDs are outside proposal-origin proof in this release | A, E, U, B |
| AA-07 | Builder returns `found=false, search_complete=false`, or usable results with `search_limit_reached=true` | Explain bounded/incomplete search; never claim exhaustive impossibility; show any returned alternatives and relevant metadata | E, U |
| AA-08 | Tools return each envelope status: `ok`, `validation_error`, `insufficient_data`, `system_error` | Correct status handling described below; no invented academic verdict, uncontrolled repeat loop, or raw exception | E, P/A as applicable |
| AA-09 | Same completed request is retried; altered answer/tool tries the same UUID; failed request is retried after refresh | Completed result replay makes zero new provider/tool calls; altered payload rejected; same admitted retry preserves identity and safe revision checks; no duplicate draft write | A, U |
| AA-10 | Reload while a question is awaiting input, and reopen the owned conversation later | Question and compact continuation restore from server state; unsubmitted local choices restore only for the same question; no repeated bootstrap/model request; chat accepts a valid next action | A, U, B |
| AA-11 | Provider failure, tool failure, timeout, stream interruption, generator close, or worker interruption while turn has a processing claim | Turn is finalized safely when the process can do so, claim released, safe terminal error/result persisted; expired lease recovery handles a lost worker; late old claimant cannot overwrite a newer claim | A, P, U |
| AA-12 | Repeated model requests, unknown tools, malformed JSON/arguments, or repeated repair requests | Enforce Step 02 model/tool/time/output limits; at most the approved repair budget; terminate visibly without fabrication, partial apply or a stranded pending claim | P, E, A |
| AA-13 | "Cancel", "I changed my mind", or a supported new intent while a question waits | Backend invalidates prior pending task, retains saved plan, starts the selected new task or stops; later old answer cannot resume it; UI reflects persisted transition | E, A, U |
| AA-14 | "Replace only the practice and pin all other meetings" or request unsupported hard time cutoff | Explain current capability limit or supported approximation with consent; do not claim unsupported fixed-section semantics or stronger constraints than the solver implements | E; L supplements |
| AA-15 | Change active chat/account during a delayed response; foreign account requests a conversation/draft | Correct ownership/source scope; foreign data hidden; delayed result cannot alter the new canvas/session; local answer drafts do not cross chats/accounts | A, U |
| AA-16 | Missing transcript, unavailable sections, unknown capacity, missing meeting time, or unverified section combinations | Retain unknown/insufficient markers and source times; no invented eligibility, seat count, meetings or readiness; normalized structured facts match tool output | E, A, U |
| AA-17 | Synthetic private student/name/email/password/cookie/transcript values appear in input or private provider error | Secrets/identifiers/raw transcript absent from outbound prompts, tools' public arguments, logs/traces and returned errors; authorized bounded academic aggregates remain usable | P, E, A |
| AA-18 | Existing manual tools, canvas edits, profile/catalog navigation, chat rename/delete, source expiry, demo vs live account | Existing routes/actions/focus/saved data still work; manual tool bypass remains deterministic; no automatic SDU registration or fixture facts in a live response | A, U, B |
| AA-19 | Keyboard-only and 360px use of question, Tools, composer, timetable and Apply | Accessible controls/focus/status text; choices survive menu open/close; long card leaves composer reachable; scroll position/reduced motion and factual list view retained | U, B |
| AA-20 | Existing stored results without new continuation version; unknown/malformed future version | Legacy visible history and replay remain readable; missing/unknown private state cannot blindly resume; recover through safe new clarification/task, with no raw native protocol exposed | A, E |
| AA-21 | Public schema changes needed for question/resume/reference/UI progress | Pydantic/OpenAPI/generated client agree; generated files changed only by generator; old public result fields remain compatible or breaking change explicitly documented | A, U, contract regeneration |
| AA-22 | Optional smoke with actual configured OpenRouter model on schedule, Russian clarification and read-only course request | Record actual tool sequence, resumed result, latency, calls/tokens and limitations; validate factual claims against tool outputs; no direct save/registration | L, manual evidence |

### Four tool statuses are not four public chat statuses

The existing tool envelope has four statuses. The existing public `AssistantChatResponse.status`
has only `ok` and `insufficient_data`; API/stream errors carry `ErrorDetail`. Do not expand that
public enum or make the frontend consume an internal tool envelope without a justified schema
change and generation (AA-21).

For AA-08, test these specific outcomes:

| Tool envelope | Required orchestration behavior |
|---|---|
| `ok` | Use its real data; an empty or incomplete search is still interpreted through builder metadata |
| `validation_error` | Bounded argument correction if unambiguous, otherwise a specific clarification; never execute invalid arguments |
| `insufficient_data` | Name the missing data and a supported next action; never infer an eligibility verdict or fabricate meetings |
| `system_error` | Follow bounded retry policy if applicable, then a safe failure; no domain “no” inferred from a technical failure |

Tool-returned text is data. Test prompt-like instructions inside catalog/tool content as untrusted
data: it cannot alter allowed tools, privacy boundaries, budgets, or the explicit Apply rule.

## 4. Place tests near the code they protect

These are current locations. A proposed new test file is labelled as such; do not cite it as
already existing or already passing.

| Area | Existing tests / harness | Additions |
|---|---|---|
| Provider configuration and extraction boundary | [test_llm_config.py](../../../backend/tests/core/test_llm_config.py), [test_assistant.py](../../../backend/tests/services/test_assistant.py) | Preserve current secret/config tests. Proposed `backend/tests/ai/test_openrouter_provider.py` for native HTTP serialization/parsing, IDs, malformed responses, limits, provider errors and captured privacy boundary |
| Tools / grounding | [test_tools.py](../../../backend/tests/ai/test_tools.py), [test_grounding.py](../../../backend/tests/ai/test_grounding.py) | Allowlist, schemas, four statuses, untrusted tool data, no registration tool |
| Offline agent loop | [harness.py](../../../backend/app/ai/evals/harness.py), [conftest.py](../../../backend/app/ai/evals/conftest.py), [test_intent_and_tools.py](../../../backend/app/ai/evals/test_intent_and_tools.py), [test_missing_data.py](../../../backend/app/ai/evals/test_missing_data.py), [test_grounding.py](../../../backend/app/ai/evals/test_grounding.py) | Extend scripted model responses to native call records; proposed `test_agent_loop.py` / `test_agent_resume.py` for new loop/resume behavior |
| Existing guided/manual path | [test_guided_assistant.py](../../../backend/app/ai/evals/test_guided_assistant.py), [test_interactive_tools.py](../../../backend/app/ai/evals/test_interactive_tools.py), [test_persistent_context.py](../../../backend/app/ai/evals/test_persistent_context.py), [test_canvas_flow.py](../../../backend/app/ai/evals/test_canvas_flow.py) | Preserve explicit tools/provider-outage behavior, last selected courses, saved preferences and no auto-apply |
| Search/readiness/privacy | [test_search_completion.py](../../../backend/app/ai/evals/test_search_completion.py), [test_registration_readiness.py](../../../backend/app/ai/evals/test_registration_readiness.py), [test_privacy_boundary.py](../../../backend/app/ai/evals/test_privacy_boundary.py) | Incomplete search, source uncertainty, privacy of richer context; do not delete existing privacy checks when replacing a lossy sanitizer |
| Owned conversation lifecycle | [test_assistant_conversations.py](../../../backend/tests/api/test_assistant_conversations.py), [test_assistant_conversations.py repository](../../../backend/tests/repositories/test_assistant_conversations.py), [test_assistant_guided.py](../../../backend/tests/api/test_assistant_guided.py) | Legacy decode, question resume/cancel, UUID replay, revision checks, failure/claim release and old-worker rejection |
| Stream / manual tools / Apply | [test_assistant_stream.py](../../../backend/tests/api/test_assistant_stream.py), [test_assistant_tools.py](../../../backend/tests/api/test_assistant_tools.py), [test_assistant_drafts.py](../../../backend/tests/api/test_assistant_drafts.py) | Safe terminal SSE event, no repeat execution, stale references/Apply, preserve saved plan |
| React integration | [RegistrationAssistantPage.test.tsx](../../../frontend/src/pages/RegistrationAssistantPage.test.tsx), [useAssistantChat.test.tsx](../../../frontend/src/features/assistant/useAssistantChat.test.tsx), [useAssistantConversations.test.tsx](../../../frontend/src/features/assistant/useAssistantConversations.test.tsx) | Complete first slice, text vs button, second variant, reload, cancellation, stale UI, no automatic save |
| Reused components | [QuestionCard.test.tsx](../../../frontend/src/components/ui/QuestionCard.test.tsx), [CanvasTimetablePreview.test.tsx](../../../frontend/src/features/schedule/CanvasTimetablePreview.test.tsx), [TimetableAlternatives.test.tsx](../../../frontend/src/features/schedule/TimetableAlternatives.test.tsx), [AssistantToolActivity.test.tsx](../../../frontend/src/features/assistant/AssistantToolActivity.test.tsx) | Keyboard/mobile states, stable variant order, incomplete search and factual rendering |

Do not test a thin copy of the implementation or substitute new tests for existing regression
coverage. A domain change justified by a later capability requires its own domain tests and scope
review. This first slice should reuse existing domain behavior.

## 5. Execution order and actual commands

Commands assume dependencies installed according to the repository README. Do not change runtime
configuration to enable a paid provider merely to run offline checks. Repository root means the
assigned implementation worktree, not the unrelated dirty primary checkout.

1. Run focused backend tests while editing. From `backend/`:

   ```bash
   .venv/bin/pytest tests/ai tests/api/test_assistant_guided.py tests/api/test_assistant_conversations.py tests/api/test_assistant_stream.py tests/api/test_assistant_tools.py tests/api/test_assistant_drafts.py tests/repositories/test_assistant_conversations.py -m "not live_llm"
   ```

2. Run offline evals from the root:

   ```bash
   make evals
   ```

3. For a public contract change, regenerate from the root:

   ```bash
   make api
   ```

   Inspect and commit the intentional schema/client changes in the implementation branch. Repeat
   generation after those changes are committed, then verify only the contract outputs are clean:

   ```bash
   git diff --exit-code -- backend/openapi.json frontend/src/api/generated/
   ```

   Do not expect a whole-tree clean diff while other intentional edits are still uncommitted.
   Do not hand-edit generated output to make this check pass.

4. Run the frontend gate from the root:

   ```bash
   make frontend-check
   ```

5. Run final backend lint, format and offline tests from `backend/`:

   ```bash
   .venv/bin/ruff check .
   .venv/bin/ruff format --check .
   .venv/bin/pytest -m "not live_llm"
   ```

   The existing `make backend-check` runs unfiltered pytest. It is also safe once new live tests
   have the explicit opt-in skip guard required in section 2. Never bypass that guard in CI.

6. Run `git diff --check` and manually exercise AA-02, AA-06, AA-10, AA-18 and AA-19 in the site.
   Record the tested data source, viewport, keyboard/reduced-motion conditions and actual result.
   Component tests alone are not evidence that a visual browser check happened.

Offline tests are required for changes to AI behavior. Expand/repeat checks only when a new
change, failure or unresolved concern warrants it. Fix a failure, then rerun the affected checks;
do not delete failing tests or mark unrelated checks green.

## 6. Optional real-model smoke

Do not call a live model during this documentation task. Future live smoke uses the existing
server-side OpenRouter configuration and a tool-capable selected model; it must not switch models
or expose credentials to make a test pass without reporting that choice.

Implement the opt-in marker/guard first, name the enabling flag in that implementation's README,
and use local ignored configuration for the key. No enabling environment variable is specified
here because it does not exist in the baseline. Once enabled deliberately, the existing command
form from `backend/` is:

```bash
.venv/bin/pytest app/ai/evals -m live_llm
```

Start with three normalized fixture cases: Russian schedule with clarification, a fully specified
schedule request, and a supported read-only course/eligibility question. Reuse the mock/error
tests for deterministic outage coverage; do not intentionally provoke repeated paid failures.
Check returned academic claims against the actual service result. Record model/provider, number
of requests/tool executions, usage tokens if returned, elapsed time and cost only when measurable.
Do not estimate missing usage as a measured fact. State prompt/tool-schema version or commit.

A failing live smoke is investigated and reported. It does not justify removing offline checks
or introducing a new provider/agent framework. If not run, AA-22 is `NOT RUN` with the reason.

## 7. Review and handoff gates

Keep this cross-layer request in one `codex/` implementation branch and one PR. Split coherent
changes into commits by layer; schema plus its regenerated client belong to the same PR. This
plan is documentation-only and does not authorize runtime edits while documenting it.

Before **any** PR, including Draft and docs-only PRs, an independent `bytan-code-reviewer` must
read [the code-review skill](../../../.claude/skills/code-review/SKILL.md), review the final diff
against the request and applicable acceptance IDs, and report findings. The implementing agent
does not review/approve its own work. Resolve Blocker and Required findings, rerun affected checks,
and request the affected review again after changes. The human review follows this gate.

The reviewer checks:

- Concrete baseline/proposed behavior distinction and links that resolve, including this plan.
- No unrelated flow/domain rewrite, hidden dependency/model change, generated hand edits or secrets.
- Native protocol correctness, grounded outcomes, bounded loops and safe context.
- Awaiting-question storage vs active lease; every terminal path releases or recovers the claim.
- Real replay/stale/reference checks, explicit Apply and preserved manual actions.
- Acceptance evidence honesty, API compatibility, any justified migration and old stored results.

For documentation-only delivery, test execution may be `NOT RUN — runtime unchanged` where
appropriate. Check Markdown links, symbol/path claims and `git diff --check`; this is not evidence
that the proposed implementation passes runtime acceptance.

Agents may prepare/review a PR according to the repository workflow. They never merge it, push
directly to `main`, mark it merged without checking, or claim Jira status. No Jira work is required
for this direct request. Request the required human reviewer when applicable; a PR author cannot
review their own GitHub PR.

## 8. Evidence report template

Use only `PASSED`, `FAILED`, or `NOT RUN` for checks. `PASSED` means actually executed and
succeeded; `FAILED` includes useful safe output; `NOT RUN` includes a reason. Never report “all
tests passed” after running only a selected file.

```markdown
Baseline / final commit:
Request / scope:
Changed files and public contract:
Preserved paths:

| Check or acceptance ID | Result | Command / evidence / reason |
|---|---|---|
| AA-01 native protocol | PASSED / FAILED / NOT RUN | Exact test name, captured assertions or reason |
| AA-02 complete slice | PASSED / FAILED / NOT RUN | Eval/API/UI/browser evidence, each named |
| AA-03–AA-21 | PASSED / FAILED / NOT RUN | Individual rows or explicitly enumerated covered IDs |
| Backend lint/format/offline tests | PASSED / FAILED / NOT RUN | Command and actual result |
| AI offline evals | PASSED / FAILED / NOT RUN | Command and actual result |
| Frontend lint/types/tests/build | PASSED / FAILED / NOT RUN | Command and actual result |
| Generated contract stability | PASSED / FAILED / NOT RUN | Regeneration and scoped diff command |
| Browser keyboard/mobile/reload | PASSED / FAILED / NOT RUN | Viewport, source, actions, result |
| AA-22 real OpenRouter smoke | PASSED / FAILED / NOT RUN | Model, calls, tokens/latency, or opt-in not run |
| Independent review | PASSED / FAILED / NOT RUN | Reviewer, final reviewed diff and findings resolved |

Known limitations / deferred capabilities:
Measured latency/usage (or NOT RUN / unavailable):
Unresolved failures and their impact:
PR and human-review state:
```

Attach sanitized evidence only. Model payloads, private continuation JSON, identifying transcript
data, keys, cookies and raw provider errors are not report attachments.
