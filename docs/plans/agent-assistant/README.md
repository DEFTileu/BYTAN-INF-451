# BYTAN agent assistant — implementation plan

Status: **Steps 01–05 complete and independently reviewed; ready for human PR review.**

This package records the user's agreed direction: one assistant uses OpenRouter through BYTAN's
own backend, selects typed tools backed by existing services, asks interactive questions when
needed, and presents schedules for explicit application. It is written for agents with limited
context. Read the assigned step and its prerequisites before editing; never infer implementation
status from the existence of these documents.

The user subsequently authorized implementation of Steps 01–05 in one PR. Step 06 remains
deferred. See [implementation evidence](IMPLEMENTATION.md) for actual behavior and check results.

## Start here

1. Read [CLAUDE.md](../../../CLAUDE.md) and [AGENTS.md](../../../AGENTS.md).
2. Read [00 — Baseline and contract](00-baseline-and-contract.md).
3. Follow [AGENT_RUNBOOK.md](AGENT_RUNBOOK.md) for branch safety, scope, execution and handoff.
4. Read the assigned numbered step and its required source files.
5. Use [05 — Validation and handoff](05-validation-and-handoff.md) to identify acceptance evidence.

All repository paths are relative to the checkout that contains this file. Never paste an old
machine-specific worktree path into an implementation command. Source links identify files and
symbols; implementation agents must inspect their current definitions.

## Verified baseline

- Repository: `DEFTileu/BYTAN-INF-451`.
- Audited commit: `786f75b66cdff2e9732b104a7b3c23b3135b9ad3`.
- [PR #87](https://github.com/DEFTileu/BYTAN-INF-451/pull/87) merged on 2026-10-09 at
  12:08:39 UTC. It supplies manual tool actions and associated reliability/UI changes.
- The audit used the committed baseline, not unrelated uncommitted performance work.
- Subsequent changes to `main` require a focused baseline comparison before implementation.

This is a source snapshot, not a report of deployment, CI, Jira or future implementation status.

## Product behavior

The first complete scenario is:

> A student asks for a schedule using the current course selection. If a material preference is
> ambiguous, the assistant asks one focused question through the existing card. The student
> answers. The backend runs the existing timetable service, shows returned variants with their
> reported limitations, and saves a
> selected variant only after the student presses Apply.

A fully specified request proceeds without redundant questions. The student can answer by card
or text, change their mind, use manual actions, and reopen the chat. Existing plan edits and newer
answers take precedence over stale suggestions. Course availability, eligibility, conflicts and
scores always come from services.

## Architecture and boundaries

```mermaid
flowchart LR
    UI[React chat, question card and schedule canvas] <--> API[Owned FastAPI conversation service]
    API <--> LOOP[Bounded agent loop and private state]
    LOOP <--> MODEL[OpenRouter Chat Completions]
    LOOP <--> TOOLS[Typed tool bridge]
    TOOLS <--> SERVICES[Existing application services and domain algorithms]
    UI --> APPLY[Explicit existing draft Apply operation]
```

OpenRouter receives selected, sanitized context and tool schemas. Our server validates and
executes requested functions. The frontend renders typed results using existing components.
Private continuation state and credentials remain server-side. The model has no saved-draft or
portal-registration write tool in this release.

MCP, multiple runtime agents, a workflow framework, a queue, a vector database and a provider
migration are outside this plan. Existing domain algorithms and SDU adapters remain the source
of academic behavior. See Step 00 for exact capability limits.

## Work sequence

| Step | Document | Primary role | Required outcome | Current implementation status |
|---|---|---|---|---|
| 00 | [Baseline and contract](00-baseline-and-contract.md) | Coordinating engineer | Verify the source snapshot, preserve invariants, identify actual contract differences. | Baseline documented; recheck when assigned. |
| 01 | [OpenRouter provider](01-openrouter-provider.md) | AI/ML engineer | Native call/result protocol works under mocked HTTP; fake evals remain usable. | Implemented; see evidence |
| 02 | [Agent loop and tools](02-agent-loop-and-tools.md) | AI/ML engineer with backend support | Bounded loop invokes live-compatible existing services with safe projections. | Implemented; see evidence |
| 03 | [Clarification and state](03-clarification-and-state.md) | Backend engineer with AI/ML support | Questions pause and resume across requests; legacy history and replay still work. | Implemented; see evidence |
| 04 | [Frontend integration](04-frontend-integration.md) | Frontend engineer | Existing cards/canvas render the contract, preserve manual actions and explicit Apply. | Implemented; see evidence |
| 05 | [Validation and handoff](05-validation-and-handoff.md) | Implementer, then independent reviewer | Acceptance evidence and review cover the final cross-layer change. | Independent approve; see evidence |
| 06 | [Later capabilities](06-later-capabilities.md) | Future assigned owner | Separately scoped capabilities after the first scenario is verified. | Deferred; not part of MVP |

Implement one coherent end-to-end schedule scenario through Steps 01–04 before broadening the
model's tool access. Steps are work packets, not separate PRs or deployable promises. Step 02's
user-question tool must not be enabled until Step 03 provides its suspension behavior. Backend
public schemas and generated client updates precede their frontend consumers.

Use one implementation branch and PR for the assigned cross-layer request unless the user
explicitly divides delivery. The documentation PR that introduces this package is a separate
documentation request. Commit by coherent layer; keep a public schema and its generated client
in the same PR. Human merge follows independent review.

## What to reuse

- Typed tools and validation infrastructure, after auditing their model-facing output.
- The working service path for live SDU data, including selection-specific loading and metadata.
- Owned conversations, request UUID replay, revision checks and fenced processing claims.
- Existing question cards, streamed status/result/error handling, schedule previews and Apply.
- PR #87's manual tool commands, fallback behavior and history/retry handling.
- Existing domain tests, fake-provider evals, generated API client and UI primitives.

The generic offline registry and working live service path are not interchangeable without a
compatibility check. Step 02 calls out their timetable-loading and completeness differences.
Likewise, JSON storage already exists, but adding private state still requires a typed codec and
updates to all readers; Step 03 specifies those responsibilities.

## Canonical decisions within this package

| Concern | Owning document |
|---|---|
| Existing capabilities and product scope | Step 00 |
| Native messages and provider failure categories | Step 01 |
| Tool allowlist, live-service bridge, model projections and execution budgets | Step 02 |
| Private stored continuation, legacy decoding and question transitions | Step 03 |
| User-visible interactions and component responsibilities | Step 04 |
| Acceptance IDs AA-01–AA-22, test commands and evidence policy | Step 05 |
| Deferred features | Step 06 |
| Assignment and handoff procedure | Agent runbook |

Proposed types, names and limits are design instructions for implementation, not current API
fields or proven performance measurements. Keep each decision in its owning document. If a
source change invalidates a plan assumption, record the concrete mismatch before adapting the
affected step; do not silently broaden the product scope.

## Research behind the approach

Official sources read during planning on 2026-10-09:

- [OpenRouter tool calling](https://openrouter.ai/docs/guides/features/tool-calling): the backend
  executes functions, retains assistant call IDs and sends tool definitions on continuations.
- [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling): clear
  schemas, explicit argument validation and server-supplied context already known to the app.
- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents):
  start with a simple bounded loop and add complexity when evidence requires it.
- [Vercel, Chatbot with tool calling](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-with-tool-calling):
  tools may request a UI interaction and continue after the user's response. This is a pattern
  reference, not a dependency or a request to migrate BYTAN to that SDK.

The repository's service contracts determine product behavior. External examples do not
authorize replacing the provider, framework, architecture or academic rules.
