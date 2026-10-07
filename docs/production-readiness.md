# API readiness audit

Audited on 2026-10-07 against `origin/main` at
`898801cde33f8de2d6dc623a86d4dcb66f7cb96d`, with fixes on
`bugfix/BYTAN-32-production-readiness`. The existing dirty checkout was preserved.
Before publication, the branch was rebased onto
`5c546fad55e1716bea6c2c29bdabc53fe714d018` (the SDU transcript correction).
The API schema and client were regenerated without drift on that base.

The service is not yet verified end to end on an authenticated production SDU account.
Do not interpret passing synthetic tests as confirmation of live quotas.

## Changes

- Local ignored `.env`: enabled `BYTAN_LLM_PROVIDER=openrouter`; the key is unchanged.
- Validate provider names and require a key for OpenRouter; hide settings inputs in startup errors.
- Accept comma-separated or JSON CORS origins. Updated the minimum pydantic-settings version.
- Cache normalized study data and section snapshots per upstream base URL and token for up to
  **10800 seconds (3 hours)**, as requested. Set `SDU_DATA_CACHE_TTL_SECONDS=0` to disable it.
  Entries are bounded, copied on reads, and cache misses for the same scope are serialized.
  Failed upstream calls do not enter the cache. The cache is process-local and disappears on
  restart; additional workers have separate caches. Expired entries are purged on subsequent reads.
- Validate an upstream token using `/auth/me` before reusing cached study data. BYTAN also checks
  the stored token's expiry before constructing the repository. Cached data does not bypass this.
- Chat questions for one course fetch only that course's sections. Course-list questions do not
  fetch any sections. Normalize and deduplicate shared sections/labs before caching, and reject
  conflicting records.
- Return normalized `section_details` and `sections_fetched_at` in chat. The timestamp records
  when BYTAN received the response, **not** when the portal last refreshed the seats. SDU Platform
  has its own configurable course cache (the adjacent backend's default is 30 minutes).
- Add `/api/v1/assistant/chat/stream`: SSE `status`, followed by a grounded `result` or safe
  `error`. The UI uses it, preserves error codes, handles expired sessions, aborts on unmount and
  does not automatically repeat the paid POST. Nginx buffering is disabled for this endpoint.
  This streams progress and a complete result; it does not stream LLM answer tokens. The model
  currently extracts an intent and the service supplies the grounded response.
- Use strict JSON schema, disable model reasoning and normalize supported Russian/Kazakh intent
  vocabulary before the privacy boundary. Neither course identifiers nor transcript data are
  sent in the model's request context.

## Tools and limits

All 12 deterministic tools were exercised through the HTTP API on synthetic data:
`get_student_context`, `get_available_courses`, `get_course_details`, `get_prerequisites`,
`check_eligibility`, `check_selection`, `explain_locked_course`,
`get_recommendation_candidates`, `recommend_courses`, `detect_conflicts`,
`build_timetable`, `update_preferences`.

This does not mean the live conversational model orchestrates all 12 tools: its public chat
implementation currently classifies `list_courses`, `list_sections`, `check_eligibility` and
`unsupported`. Full conversational Q&A remains incomplete under BYTAN-32. Live SDU lacks
prerequisite policy; dependent tools return `insufficient_data`. Credit limits are not enforced
and missing credit metadata does not block tools or drafts.
BYTAN never submits a registration to the portal.

## Production observations and remaining verification

- **PASSED**: public production `/health` answered `production` / `live`; public auth methods
  report SDU Platform enabled.
- **PASSED**: OpenRouter listed the configured `deepseek/deepseek-v4.1-flash` model; the installed
  key authenticated. A real initial structured intent request completed in 2.16 seconds.
- **PASSED**: a network SSE smoke test with the real provider and synthetic catalog delivered
  progress at 0.027 seconds and a grounded result at 1.544 seconds (four sections).
- Live multilingual probes exposed a Kazakh classification failure and intermittent provider
  errors. After the Kazakh intent normalization and strict schema changes, the final Russian,
  Kazakh and English probes **PASSED**, respectively in 1.94, 1.11 and 1.72 seconds. This is a
  bounded smoke test; the provider can still time out and the API surfaces that as a safe error.
- **NOT RUN**: authenticated production quotas and production streaming through deployed nginx.
  The original browser attempt was denied. In the follow-up chat on 2026-10-07, Computer Use
  was available, but binding the supplied Chrome tab failed with
  `unsupported Codex auth method: apikey` before any page or authenticated session could be
  inspected. The tab mention was HTML-entity decoded after an initial mention-format error.
  This follow-up failure does not establish whether the earlier site permission has changed.
  No alternate authenticated access was attempted. The earlier read-only SSH connection to
  the configured server timed out and was not repeated without new evidence, so the deployed
  revision, effective model provider and key configuration remain unverified.
- **NOT RUN**: deployment. These changes require human review/merge and a deployment of the
  updated API, client and nginx configuration before a production streaming check can pass.

For the server, configure `BYTAN_LLM_PROVIDER=openrouter`,
`BYTAN_LLM_MODEL=deepseek/deepseek-v4.1-flash`, an existing server-only `BYTAN_LLM_API_KEY`,
and `SDU_DATA_CACHE_TTL_SECONDS=10800`. Updating a local `.env` does not update production.

Once browser access works, the remaining read-only checks are: inspect authenticated course
section quotas and their available timestamps; identify the deployed revision and effective
server configuration where exposed; then test production SSE only if the stream-capable
revision has been deployed. A live quota response alone cannot verify a 3-hour BYTAN cache
configuration or the upstream portal's seat freshness. No live registration should be submitted.

## Final checks

- **PASSED**: frontend lint, typecheck, 411 tests and production build on the updated base. The build reports its
  existing large-chunk warning; this did not fail the build.
- **PASSED**: OpenAPI equals the application schema and all component references resolve;
  generated TypeScript client regenerated using the project generator.
- **PASSED**: backend Ruff, formatting and all 771 tests on the updated base, including offline AI evals, migrations,
  the complete 12-tool HTTP smoke test, cache isolation/expiry/revocation, and SSE error handling.
- **PASSED**: independent `bytan-code-reviewer` re-review of the corrected code, verdict
  **approve**. Both initial Blockers and both Required test gaps were resolved. Reviewer personally
  ran 48 focused backend tests, 48 frontend hook/page tests, backend Ruff/format, diff checks and
  schema equality. Reviewed base/HEAD:
  `898801cde33f8de2d6dc623a86d4dcb66f7cb96d`, including working-tree and untracked files.
  The publication re-review against `5c546fad55e1716bea6c2c29bdabc53fe714d018`
  found no Blocker or Required code findings and independently re-ran the same 48 backend
  and 48 frontend checks successfully. The Jira connector was unavailable for a fresh read;
  prior live issue verification is historical evidence, not a new confirmation of board state.

The implementation is committed on the named issue branch in
`/private/tmp/bytan-production-readiness` for a Draft PR. Nothing has been merged or deployed.
Authenticated production quotas and deployed streaming remain unverified; the existing public
production site cannot demonstrate the new cache or streaming behavior until these changes are
merged and deployed. Full conversational orchestration remains incomplete under BYTAN-32.


## Conversation API startup compatibility

The API image uses Python 3.12. A class method named `list` in
`AssistantConversationRepository` shadowed the builtin used by a later `list[Turn]`
annotation. Without postponed annotations, importing the application raised
`TypeError: 'function' object is not subscriptable` on Python 3.12. Railway rejected
both the chat-history and subsequent credit-policy deployments and continued serving
the previous image, whose conversation endpoints returned 404.

Postpone annotations in that repository. Verify imports, OpenAPI generation and the
conversation route with Python 3.12 and the actual `Dockerfile.api` image; a local
Python 3.14 import check alone does not reproduce this failure. The startup regression
requires the conversation-list route to appear in OpenAPI and return the existing
401 `not_authenticated` envelope when called without a session.

After deploying, confirm Railway promotes the intended revision, the database reaches
`a7d9f1b3c5e8`, and the conversation list returns 200 for an authenticated account
through both the API domain and the frontend proxy. `/health` alone is insufficient.
GitHub backend/frontend workflows were manually disabled during this incident; no
GitHub CI result is inferred from a successful Vercel frontend deployment.
