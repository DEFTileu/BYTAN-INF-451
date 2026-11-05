# Assistant chats and sessions

Normal assistant workspaces, including fixture accounts, persist chats in PostgreSQL. The
explicitly enabled mock question tool remains an in-memory prototype.

| Data | Storage |
|---|---|
| Chat identity, owner, linked plan, compact context | `assistant_conversations` |
| User message, grounded result, status, original plan revision | `assistant_turns` |
| Courses, selected sections, explicitly applied preferences, saved comment | `assistant_drafts` |
| BYTAN login | Signed `bytan_session` HttpOnly cookie |
| SDU access token | Encrypted `sdu_platform_tokens` row |

Chats and plans are separate aggregates. Each chat references one owned plan, and every lookup
is scoped to the authenticated account and its fixture/live mode. Reading history only needs
BYTAN authentication; it does not contact SDU or the model. Fresh tool execution still requires
the appropriate data-source session. The chat API never accepts a client-supplied plan snapshot.

## User flow

1. Open a chat from the sidebar, or create a new chat with its own empty plan. The URL carries
   `chat` and `draft` references so reloads restore the workspace.
2. Send a message from the composer or canvas comment. The backend commits the user message
   before executing the request, streams progress, and commits the result before delivering it.
   The client shows the submitted message and progress immediately, then displays the received
   result while history, chat list and plan refresh in parallel. Controls stay disabled until
   that refresh finishes so the next submission uses the refreshed conversation revision.
3. Course reference follow-ups reuse the last explicit, validated course target. Schedule
   follow-ups retain structured preferences. Saving a changed preference form replaces that
   conversational preference base; saving a comment or changing sections does not erase it.
4. Review suggestions and explicitly apply a timetable or preferences. Chat suggestions never
   silently alter the saved plan. Reopened previews retain their original plan revision and are
   disabled after that plan changes. Historical seat snapshots are not refreshed seat guarantees.
5. Load earlier messages or more chats when necessary. Each chat's three-dot menu can rename or
   delete it. Deleted chats disappear from the workspace; their data stays in the database. The
   saved plan remains available and can start a fresh chat. The interface has no deleted-chat
   archive or Undo. BYTAN never submits registration to SDU.

The assistant retains compact course targets and preferences, rather than arbitrary facts from
freeform conversation. The current provider still classifies sanitized intent vocabulary; private
messages, saved dialogue, identifiers and transcripts are not forwarded to it. Academic verdicts
and schedules continue to come from deterministic services.

### Run tools from the composer

Open **Tools** beside the message field to browse courses, find sections and seats, check
prerequisites, build a timetable, or check the saved plan. These actions dispatch a typed command
directly to the backend without asking the model to interpret button text. Missing course choices
are collected through the existing guided question card. Results reuse the section selector and
timetable comparison controls; applying a variant remains an explicit student action.

Tool turns appear in saved history and can be retried. The response lists the tools reported by
the backend under **Tools used**. This is a record of calls, not a claim that every call succeeded:
the answer still explains missing data and any limits of the result. When an optional model call
fails, supported freeform requests can fall back to local intent recognition and the same
deterministic services. Unsupported wording may require clarification or a tool selection.

## Retries and interruptions

Each submission has a UUID bound to its message or tool action and chat. The client reuses it for
retries, while the database enforces uniqueness. A completed retry replays the saved result, even if the submitted
revision is old, without repeating tool/model execution. Different concurrent submissions use an
atomic conversation revision check; one is admitted and the other receives HTTP 409.

Pending messages appear in restored history and are polled while processing. A failed or interrupted
latest message can be retried. A disconnected client can recover an already committed response
from history. An interrupted worker claim expires after ten minutes, allowing retry; this is a
processing lease, not a retention period. Each attempt has a separate fencing token, so an old
worker cannot overwrite a newer retry's result. There is no background delivery guarantee or
automatic chat-retention policy in this change.

The chat list and message history are paginated. Account changes clear private query caches and
remount the workspace; late errors from an old workspace cannot sign out the new account.

New chat creates a fresh empty plan and then its chat. Repeating chat creation for the same plan
returns the same active chat; each fresh plan gets independent history. Deleting a chat marks it
deleted, interrupts pending work and hides it from normal reads and lists. Its messages and compact
context remain stored. Creating another chat for the same plan starts with empty history while the
deleted record remains separate in the database. A deleted conversation's identifier no longer
resolves through the public API, so a late worker cannot save results into it. The plan is a
separate record and is not deleted. No deleted-chat list or restore route is exposed to clients.

Renaming an active, owned chat trims and validates its title and advances its conversation revision.
The client supplies the current revision so a stale rename cannot overwrite a newer conversation
update; after success it updates the cached summary and active history before the next message.

## API and deployment

- `GET /api/v1/assistant/conversations?offset=0&limit=50`
- `POST /api/v1/assistant/conversations` with an owned `draft_id` (idempotent per plan)
- `GET /api/v1/assistant/conversations/{id}?before=<sequence>&limit=50`
- `PATCH /api/v1/assistant/conversations/{id}` with `title` and `revision` (rename)
- `DELETE /api/v1/assistant/conversations/{id}` (hides chat; retains history and plan)
- `POST /api/v1/assistant/conversations/{id}/turns/stream` with `request_id`, `revision`, `message`

For a direct tool turn, send `action: "run_tool"` and one `tool` value:
`list_courses`, `list_sections`, `check_eligibility`, `build_timetable`, or `check_draft`.
Omit `message` and `answer`; an optional `language` selects the guided copy. The server obtains
the plan and course context from the owned conversation. `tool` is rejected on other actions,
and unsupported tool names are rejected during request validation. History returns the action
and tool name so the client can label and retry the command after a reload. The existing encoded
turn input stores this metadata; no database migration is needed for tool actions.

The old stateless `/assistant/chat` and `/assistant/chat/stream` contracts remain available.
They do not create saved history. Normal workspaces use the authenticated turn endpoint.

Both streaming endpoints use SSE: `status` reports work in progress, followed by a terminal
`result` or `error`. For native agent turns, the saved-chat endpoint emits status immediately
before each model call and each accepted tool attempt. These messages contain no model text,
tool arguments, or results. Replies and structured results come from deterministic services and
guided templates, so this is not a token stream. Disconnects are handled between synchronous
steps; an in-flight model or tool call must return before its claim can be released. The
server keeps the request session open until that step returns. Cancellation observed before
finalization interrupts the turn; a result already being finalized can still be saved and replayed.
The nginx
streaming location covers both endpoints with buffering disabled and a 300-second read timeout.

Apply Alembic revision `3c8d9e2f6a10` before starting the API version that uses these tables
(`alembic upgrade head`). Railway's pre-deploy migration command must remain enabled. The
earlier `a7d9f1b3c5e8` migration creates empty chat entries for existing saved plans; past React-only
dialogue cannot be recovered. Revision `c8f125d8907f` adds nullable `deleted_at`. The latest
migration replaces the one-chat-per-plan constraint with a unique index on active chats only.
Downgrading the latest migration gives duplicate archived chats copies of their plans so no chat
history is lost. Downgrading `c8f125d8907f` removes deletion markers, making archived chats visible
to the previous application version. Downgrading the earlier conversation-table migration removes
chat history and preserves plans/accounts.

Configured OpenRouter free-text conversation turns now use the native bounded agent loop.
Manual tool/navigation/bootstrap and legacy guided answers preserve their deterministic path.
Each native HTTP turn permits at most six model requests, four tool attempts and one argument
repair, with a 45-second request budget and model timeouts capped at 15 seconds/remaining time.
Completed retries make zero calls; waiting for a question answer completes and releases the claim.

Native questions use `purpose=clarification`, with a neutral Continue action. Public `language`
keeps controls consistent without manufacturing a guided flow. Private versioned state and an
optional complete schedule snapshot live in the existing result JSON column; history and SSE
expose only the public response. A schedule snapshot keeps original variant order even when a
later tool focuses a variant or returns section details. Owned references resolve server-side.
Keep the compatible decoder when rolling back runtime routing; old binaries cannot read wrappers.

The configured model is unchanged. Output is capped at 1024 tokens per request. A typical build
uses one selection request and one continuation; a question uses one request and resumes in a
new turn. Actual live token cost/latency remains unmeasured. Final factual summaries are generated
from validated service metadata; native prose cannot invent an academic result. EN/RU/KK controls
and summaries are supported; detailed service reasons may still be English. See
[implementation evidence](plans/agent-assistant/IMPLEMENTATION.md).

## Preview and image download

The schedule UI is a read-only preview. Variant switching never patches the stored plan.
Download renders the selected timetable into a PNG in the browser, including eleven display
periods (08:30–09:20 through 18:30–19:20), normalized meeting facts and uncertainty notes.
Off-range/missing-time data remains disclosed. No upload, paid model request or SDU write is
performed by download. Students can also take a screenshot.

Existing draft rows remain an internal conversation substrate for preferences, ownership, history
and older clients. This change does not delete saved records or remove the compatible API; the
current preview exposes no Apply, manual section-selection or draft-editor actions. Chat input
and Question tool collect preferences. Existing full schedule snapshots keep owned references.

## Paid-model access and quotas

Anonymous requests to `/assistant/chat` and `/assistant/chat/stream` are always interpreted by the
local interpreter; the OpenRouter extractor and provider are installed only for a signed-in account.
Every paid call goes through `app.services.llm_usage.LlmUsageGuard` (in-process, per API worker):

| Setting | Meaning (0 = disabled) |
|---|---|
| `BYTAN_LLM_ACCOUNT_RATE_LIMIT` / `BYTAN_LLM_IP_RATE_LIMIT` | paid calls per account / client IP per `BYTAN_LLM_RATE_WINDOW_SECONDS` |
| `BYTAN_LLM_ACCOUNT_MAX_CONCURRENT` | simultaneous paid calls per account |
| `BYTAN_LLM_BUDGET_CALLS` | paid calls per `BYTAN_LLM_BUDGET_WINDOW_SECONDS`, whole deployment |

Failures use the standard error envelope: `429 assistant_rate_limited` with a `Retry-After` header
and `details.retry_after_seconds`, and `503 assistant_budget_exhausted` (no paid call is issued). On
the stream endpoint the same code and `http_status` arrive as an `error` event. The client IP is
`request.client.host`; behind a proxy, configure proxy-headers trust so it is the real client.

One agent turn can issue up to `MAX_MODEL_CALLS` (6, `app/ai/orchestration/agent.py`) provider
calls, and each takes a rate and budget slot; size the limits in calls, not in user messages.

Per-IP limits need the real client address. `Dockerfile.api` starts uvicorn with `--proxy-headers`
and `--forwarded-allow-ips "$BYTAN_FORWARDED_ALLOW_IPS"` (default `127.0.0.1`, which trusts no
proxy). Set it in `.env.production` to the nginx container's address, or `*` since the API
publishes no port and is reachable only through nginx, which sets `X-Forwarded-For`
(`deploy/nginx/bytan.conf`).
