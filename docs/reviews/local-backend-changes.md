# Local backend change reconciliation

All 29 files in this layer from the original 51-file local change set were examined
against GitHub main `726cc8d614c257e0f9743a511ece01746c757693`. The local source HEAD was
`615be453261892e314caa2d54f6815bba8d3925b`. Each row records the disposition of its local change.

The user requested two full PRs and previously specified “without demo”. This PR carries the
remaining applicable changes and preserves the later production implementation wherever local
files described superseded behavior. There is no database model change or migration in this
remaining change set; current SDU account identity work is already on main.

| Original local file | Disposition |
|---|---|
| `Makefile` | Demo targets excluded by the user’s later “without demo” instruction; current development/check targets retained. |
| `backend/app/ai/evals/test_offline_assistant.py` | Original assertions target an obsolete response shape. Current grounding, missing-data and registration-readiness evals exercise the replacement engines. |
| `backend/app/ai/evals/test_plan_extraction_multilingual.py` | Replaced by current guided-assistant, quota-request and canvas-flow multilingual evals; preserve their current intent-only extraction and local preference parsing. |
| `backend/app/ai/orchestration/openrouter.py` | Current production extractor already bounds structured output and filters identifying data; retain the current intent-only contract. Original protocol assertions migrated into tests/ai/test_openrouter.py. |
| `backend/app/ai/prompts/assistant-plan-v1.md` | Obsolete prompt with extracted course/preference fields; current provider system prompt permits intent only and parses identifiers/preferences locally. |
| `backend/app/ai/schemas/assistant_plan.py` | Current extra-forbid intent-only schema replaces the older extracted course/preferences schema; retain current API and add academic-claim rejection regression coverage. |
| `backend/app/api/dependencies/services.py` | Current main already wires OpenRouter, account-selected live repositories and the assistant; preserve transcript and live-source dependency providers. |
| `backend/app/api/routes/__init__.py` | Assistant routes already included in main alongside draft/conversation routes; preserve the full current route set. |
| `backend/app/api/routes/assistant.py` | Current chat and stream endpoints replace the old chat-only route; preserve both. |
| `backend/app/core/config.py` | CORS CSV/JSON parsing, default model and hidden API key already implemented, with stricter provider/startup validation; preserve current configuration. |
| `backend/app/domain/timetable/solver.py` | Deduplicated course inputs, same-course blocking pairs and no partial schedule when a course is unavailable are already implemented in current main. |
| `backend/app/schemas/assistant.py` | Older selected_course_codes/eligibility/recommendations response would replace the live contract. Retain current course_codes, section_ids, guided and streaming fields. Blank internal turns are intentional for guided bootstrap. |
| `backend/app/schemas/timetable.py` | Backend PR: migrate earliest_start < latest_end validation onto current Weekday/required_free_days schema. |
| `backend/app/services/assistant.py` | Current repository-scoped live assistant, drafts, streaming and guided state supersede the local fixture-first implementation; preserve current account isolation and contract. |
| `backend/openapi.json` | Retain current full OpenAPI rather than replacing it with the older chat schema; regeneration must remain clean for validation-only changes. |
| `backend/pyproject.toml` | httpx is already a runtime dependency and pydantic-settings >=2.7 already required on main. |
| `backend/tests/ai/test_openrouter.py` | Backend PR: migrate structured-request, privacy, provider failure and extra academic-field rejection tests to the current extractor interface. |
| `backend/tests/api/test_api.py` | Backend PR: equal/reversed time-window and invalid-weekday HTTP regression tests. |
| `backend/tests/api/test_assistant.py` | Old DTO assertions superseded by current assistant service/stream/guided/conversation tests; retain current response shapes and bootstrap behavior. |
| `backend/tests/api/test_assistant_openrouter.py` | Current service/privacy evals and tests/core/test_llm_config.py cover account isolation, provider selection and hidden errors; do not restore old extractor arguments. |
| `backend/tests/api/test_openrouter_configuration.py` | Missing API key now fails at startup through current Settings validation; retain stronger current behavior instead of the old route-time 503. |
| `backend/tests/core/test_config.py` | Backend PR: retain original environment-example, CSV/JSON CORS and hidden-key regression tests against current settings. |
| `backend/tests/domain/test_timetable.py` | Current domain tests already cover unavailable courses, duplicate inputs and conflicting lecture/practice sections. |
| `backend/tests/services/test_assistant_extraction.py` | Replaced by current local course parsing, schedule preference parsing and guided/canvas-flow tests; provider no longer supplies academic facts or course targets. |
| `frontend/src/api/generated/index.ts` | Retain output generated from current full API; older chat-only generated exports must not replace live endpoints. |
| `frontend/src/api/generated/sdk.gen.ts` | Retain current generated live chat/stream/draft/conversation client; no hand edits. |
| `frontend/src/api/generated/types.gen.ts` | Retain current DTOs generated from current full OpenAPI; validation-only changes generate no schema diff. |
| `scripts/run-demo.py` | Local demo launcher excluded by the user’s later “without demo” instruction. |
| `scripts/start-db-tunnel.sh` | Local machine-specific SSH defaults stay local; retain configurable environment variables rather than commit a personal absolute key path. |
