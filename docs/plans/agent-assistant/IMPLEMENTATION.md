# Native assistant implementation and evidence

Status: implementation and independent review complete; ready for one PR and human review.
Base: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`. Direct user assignment, no Jira changes.

## Delivered behavior

The owned conversation endpoint routes configured OpenRouter free-text/native answers through
`NativeAgent`. Bootstrap, manual tools/navigation, legacy guided answers and fake mode retain
existing behavior. Stateless endpoints retain their existing extractor path.

Nine tools are enabled: `get_student_context`, `get_study_courses`, `ask_question`,
`update_preferences`, `build_timetable`, `get_course_details`, `check_eligibility`, `check_draft`,
`show_timetable_variant`. Every tool has constrained input, validated compact output and the
four internal statuses. Live scheduling still uses selection-aware services and preserves missing
meetings/capacity, cached-seat times and unverified SDU component pairing. No domain rules changed.

A question completes the HTTP turn and persists a private typed continuation. Button answers and
uniquely recognized EN/RU/KK text map to server values. Ambiguous or negated answers keep the
question; cancel and supported new tasks invalidate it. Custom course/preference answers require
validation. Legacy JSON and recoverable unknown versions remain visible but cannot blindly resume.

Private state, response and optional complete schedule snapshot share the existing result JSON
column; no migration or new proposal table. The snapshot preserves original variant order across
subsequent reads/focused previews. References resolve through owned stored history and revision.
Read targets remain distinct from scheduling selections. Apply submits the preview's originating
revision; arbitrary valid IDs with the current revision are outside proposal-provenance proof.

Public additions: question `purpose` defaults to `guided`; response `language` is optional.
OpenAPI and frontend types are generated. Native Continue and busy controls follow EN/RU/KK.
Factual summaries come from service metadata, never unchecked model prose. Detailed service
reasons can remain English. Model-generated question labels are replaced with server choices.

## Bounds and privacy

Six model calls, four tool attempts, one argument repair, 45-second turn budget, model timeout
at most 15 seconds/remaining time, 1024 output tokens. Repeated no-progress calls terminate.
Sequential upstream reads share the request deadline, streamed reads check it, cache-lock waits
are bounded and existing solver search remains limited to 200,000 combinations. This is not hard
CPU/thread cancellation: an already running synchronous chunk/read or solver can finish after
the deadline; its result is rejected and no subsequent call starts. Turn lease remains unchanged.

Only vocabulary-filtered task meaning, validated course selections/read targets, compact facts,
preferences without instructor names and relevant result metadata reach the provider. No full
history, transcript, identity, credentials, room/instructor names or raw SDU objects. Data text
cannot expand the tool allowlist. Outbound model prose never authorizes a draft or portal write.

Configured model remains `deepseek/deepseek-v4.1-flash` (or the existing environment override).
A typical build uses two model calls; a clarification pauses after one and resumes in another
request. Live usage/cost and model quality are not established by scripted tests.

## Verification record

- PASSED: full backend suite: 1043 tests; Ruff lint and format.
- PASSED: final affected native API, concurrency, codec, provider, bridge and eval suite: 274 tests.
- PASSED: offline AI eval suite: 124 tests.
- PASSED: frontend full suite: 47 files / 481 tests, lint, typecheck, build and scoped formatting.
- PASSED: actual browser over isolated synthetic backend/ScriptedProvider: question/reload,
  keyboard Continue, no save before Apply; mobile 375 × 667 List/Apply, 2 saved sections and
  required Friday; stale preview disabled; Tools Escape returns focus and retains choice.
- PASSED: exact 360 × 800 Chrome responsive check: native English question, composer, keyboard
  Required/Continue, Tools Escape/focus/retained choice, factual List preview. Preview left draft
  revision 1 with no sections. Tab/Return on Apply returned PATCH 200, saved 2 sections/3 meetings
  and required Friday; old chat preview then disabled. Test tab closed, DevTools/device mode
  restored, disposable backend/frontend processes stopped.
- NOT RUN: real SDU and optional real OpenRouter smoke; no live credentials/data or paid calls.

## Acceptance evidence map

| Scenarios | Main evidence |
|---|---|
| AA-01/02/03/04 | `test_openrouter_provider.py`, `test_native_agent.py`, `test_native_assistant.py`, native page tests; browser schedule/clarification |
| AA-05/06/09/10/11/15/20 | native state/API codec tests plus existing conversation/draft/claim/repository ownership and replay tests; page Apply/reload/chat-switch regressions |
| AA-07/08/12/14/16/17 | native bridge/evals, existing search/readiness/privacy suites, provider protocol/error tests, execution-budget tests |
| AA-13 | native cancellation/switch evals, API and page cancellation/reload tests |
| AA-18/19 | existing manual/guided/frontend suite and synthetic browser keyboard/mobile checks; exact 360px keyboard/preview/Apply PASSED |
| AA-21 | generated purpose/language contract and frontend compatibility tests; repeat generator hash stability check PASSED |
| AA-22 | NOT RUN, optional opt-in real-model smoke |

Recommendations/candidates remain deferred under Step 06: no ranked public assistant mapping,
and the generic recommendation path eagerly loads a catalog. Fixed sections, hard time cutoffs,
MCP, automatic registration and new background infrastructure remain outside this assignment.

## Rollback and handoff

Keep `decode_turn_result` when disabling native execution; older binaries cannot consume wrapper
rows. Do not remove the compatible decoder after wrapper writes. Waiting questions need a new
request/tool if provider execution is disabled. Completed retries retain zero-call replay.

Independent review initially requested five corrections (cancel+switch, schedule references,
read targets, mutable ORM refresh comparison, native UI language), plus stale preferences on old variants. Corrections and behavior tests
are present; final independent verdict: **approve**, reviewer `/root/native_final_review`, base/HEAD before
commit `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`. Tracked and new files were reviewed;
no Blocker/Required findings remain. Optional live smoke stays NOT RUN.

## Preview-only follow-up

The later user decision supersedes the Apply/editor UI described above: students preview
variants and download a PNG or take a screenshot. The PNG is generated entirely in the browser,
with factual meeting data and uncertainty notes. It never PATCHes a draft. Existing database/API
and private conversation state remain for ownership, preferences, history and compatibility.
Manual draft editor/Apply/section selection are no longer exposed in the current UI. No migration
or deletion of existing stored plans is part of this change. Agent replies now describe download.
