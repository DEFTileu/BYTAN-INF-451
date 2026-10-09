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
5. Load earlier messages or more chats when necessary. Each chat's three-dot menu can rename it or
   permanently delete its messages and history. The saved plan remains available and can start a
   fresh chat. There is no deleted-chat archive or Undo in the sidebar. BYTAN never submits
   registration to SDU.

The assistant retains compact course targets and preferences, rather than arbitrary facts from
freeform conversation. The current provider still classifies sanitized intent vocabulary; private
messages, saved dialogue, identifiers and transcripts are not forwarded to it. Academic verdicts
and schedules continue to come from deterministic services.

## Retries and interruptions

Each submission has a UUID bound to the message and chat. The client reuses it for retries, while
the database enforces uniqueness. A completed retry replays the saved result, even if the submitted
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
returns the same active chat; each fresh plan gets independent history. After permanent deletion,
creating a chat for that plan starts with empty history. A deleted conversation's identifier no
longer resolves, so a late worker cannot save results into it. The plan is a separate record and
is not deleted.

The existing deleted-chat list and restore endpoints remain for records soft-deleted by earlier
versions. They are not called by the current sidebar. Creating a fresh chat for one of those plans
discards its old deleted conversation rather than reviving its messages.

Renaming an active, owned chat trims and validates its title and advances its conversation revision.
The client supplies the current revision so a stale rename cannot overwrite a newer conversation
update; after success it updates the cached summary and active history before the next message.

## API and deployment

- `GET /api/v1/assistant/conversations?offset=0&limit=50`
- `GET /api/v1/assistant/conversations/deleted?offset=0&limit=50` (legacy soft-deleted chats)
- `POST /api/v1/assistant/conversations` with an owned `draft_id` (idempotent per plan)
- `GET /api/v1/assistant/conversations/{id}?before=<sequence>&limit=50`
- `PATCH /api/v1/assistant/conversations/{id}` with `title` and `revision` (rename)
- `DELETE /api/v1/assistant/conversations/{id}` (permanently deletes chat and turns; preserves plan)
- `POST /api/v1/assistant/conversations/{id}/restore` (legacy soft-deleted chat restoration)
- `POST /api/v1/assistant/conversations/{id}/turns/stream` with `request_id`, `revision`, `message`

The old stateless `/assistant/chat` and `/assistant/chat/stream` contracts remain available.
They do not create saved history. Normal workspaces use the authenticated turn endpoint.

Both streaming endpoints use SSE: `status` reports work in progress, followed by a terminal
`result` or `error`. The current provider classifies intent; it does not generate the reply text.
Replies and structured results come from deterministic services and guided templates, so this is
not a token stream. An already classified intent is reused throughout the turn. The nginx
streaming location covers both endpoints with buffering disabled and a 300-second read timeout.

Apply Alembic revision `c8f125d8907f` before starting the API version that uses these tables
(`alembic upgrade head`). Railway's pre-deploy migration command must remain enabled. The
earlier `a7d9f1b3c5e8` migration creates empty chat entries for existing saved plans; past React-only
dialogue cannot be recovered. The new migration adds nullable `deleted_at`, preserving existing
chats and turns. Downgrading only this migration preserves all records but loses the deletion
markers, making those chats visible to the previous application version. Downgrading the earlier
conversation-table migration removes chat history and preserves plans/accounts.

No additional provider round trips are introduced: at most one existing intent-classification
call per new processed turn when OpenRouter is configured, and none for completed-result replay.
The existing call has a 512-token output cap; actual provider usage/cost depends on the model.
