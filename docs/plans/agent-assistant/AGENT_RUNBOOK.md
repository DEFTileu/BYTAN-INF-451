# Agent runbook — execute one bounded assignment

This runbook is for a coding agent implementing an explicitly assigned step of the
[agent-assistant plan](README.md). During the documentation-only request, write/review documents
only. Reading this file does not grant permission to begin runtime implementation.

## Read order and authority

Read `CLAUDE.md`, `AGENTS.md`, Step 00, this runbook, the assigned step, its source map and the
applicable acceptance rows in Step 05. Then read the repository skills for the layer being
edited. User instructions and repository invariants govern; these documents refine scope.

Use source code and tests to confirm what exists. Treat “proposed” types, example payloads,
suggested test paths and operational limits as design targets, not already available symbols.
If newer source invalidates a target, identify the mismatch and make the smallest compatible
adaptation. Ask only when the adaptation changes product behavior, scope or a published contract.

Do not load the entire repository or all plan files into every delegated task. Load the overview,
shared contract and the current step, then follow its source links. This keeps the active context
focused without omitting cross-layer obligations.

## Assignment template

The coordinating agent or human can use this template:

```text
Implement Step <number> of docs/plans/agent-assistant/.
Repository checkout: <verified absolute checkout path>.
Branch/base: <existing task branch and actual base SHA>.
Read CLAUDE.md, AGENTS.md, README.md, 00-baseline-and-contract.md,
AGENT_RUNBOOK.md, the assigned step and its required source files.
Acceptance IDs: <specific AA IDs from Step 05>.
You own only: <explicit files or narrow directories>.
Other owners: <files assigned elsewhere; do not modify them>.
Prerequisite evidence: <actual completed work/tests, not assumptions>.
Implement only this assignment. Preserve existing live-service and manual flows.
Do not expand domain rules, providers, dependencies or infrastructure.
Return the handoff template with real checks and remaining dependencies.
Do not merge. Do not create a PR before independent review.
```

When delegated only a subtask, return its result to the coordinator. Do not create a separate
branch/PR for each layer of the same cross-layer request. One file has one active writer; split
independent files or serialize shared edits. AI orchestration changes follow the services and
contracts they call; frontend changes follow generated backend contracts.

## Before changing files

1. Inspect branch, HEAD and `git status --short`. Record existing changes.
2. Use the clean task checkout. Preserve unrelated dirty work; do not run destructive Git
   cleanup, reset another task's files, or sweep all changes into a commit.
3. State the concrete behavior that changes and the paths it needs.
4. Read callers and relevant tests around those paths. Confirm data-source, privacy, revision
   and replay behavior before reusing a helper.
5. Identify existing primitives. Prefer the current services, question card, SSE handling,
   generated DTOs, canvas, Apply and test fixtures.
6. Write/update meaningful behavior tests alongside AI, API or state changes. A fixture or mock
   must not hide the integration condition being tested.

Routine choices such as naming a private helper or adding a focused regression test do not
require user permission. A requirement to change solver semantics, switch providers, introduce
a table/framework, bypass ownership, or remove a supported flow is a scope issue to report.

## While implementing

- Keep the diff inside the assigned paths. A dependency discovered elsewhere must be explained
  to its owner before editing it; do not silently take ownership of a shared file.
- Reuse live application services. Do not replace selection-specific SDU reads with eager full
  catalog reads simply because the offline registry has a convenient method.
- Keep one provider boundary and one bounded orchestration path. Do not leave two new competing
  implementations or enable a partially wired question tool in production.
- Preserve four internal tool statuses and the existing public response semantics. Translate
  explicitly; do not assume internal enums already belong in HTTP DTOs.
- Validate all model arguments and reference resolution server-side. Known account/draft/session
  values come from the application. Native model IDs are not authorization tokens.
- Keep current academic facts separate from user preferences. Normalize and bound model context
  before sending it; do not remove the privacy boundary to preserve conversational meaning.
- Use service output for the full browser result and a bounded typed projection for the model.
  Preserve uncertainty, incomplete-search flags and construction caveats in both.
- If the public contract changes, update backend schemas, run `make api`, inspect the generated
  diff and consume generated types. Do not hand-edit generated code or copy server DTOs into UI.
- If a private stored format changes, update every codec consumer and legacy replay test in the
  same coherent change. Keeping the SQL column unchanged does not make compatibility automatic.
- Keep saves explicit. A chat reply such as “use the second one” may select/highlight a preview;
  it does not bypass the established Apply action for this release.
- Preserve manual actions, language handling, account isolation, keyboard focus, error/empty
  states and small-screen behavior. Avoid unrelated redesign/reformatting.

## Checks and stopping points

Use the assigned step's checks during development and Step 05's final applicable checks before
review. Run commands from the documented directory and configured environment. A new test path
marked “proposed” must be created before invoking it.

Stop at the assigned step's exit condition. If it depends on a later step, report that dependency
and keep the unfinished runtime disabled. Do not advertise a partial provider adapter as a
working website agent. Do not mark the package's future steps complete because files exist.

Stop and report a concrete blocker if:

- A required service capability does not exist and implementation would invent a domain rule.
- The configured model cannot support the needed protocol without a model/provider decision.
- A new persistence aggregate, dependency, public breaking change or product behavior is needed.
- Resolving a source mismatch would require discarding unrelated work or lowering an invariant.

An ordinary failed test is work to fix within scope. Missing optional live-model credentials are
reported as `NOT RUN`, not as a reason to skip deterministic implementation checks.

## Handoff template

```markdown
Assigned step / scope:
Base SHA / branch / current HEAD:
Pre-existing changes preserved:

Behavior implemented:
Files changed and why:
Public schema + generated client changes:
Private stored format + legacy/replay compatibility:
Runtime wiring/enablement state:

| Check / AA ID | PASSED / FAILED / NOT RUN | Exact command and evidence or reason |
|---|---|---|
| ... | ... | ... |

Unresolved failure or prerequisite:
Next owner and exact files/contracts they need:
Known limitations and deferred scope:
Independent-review state:
```

Report what was actually exercised. Offline scripted tests do not establish the real model's
tool-selection accuracy. UI unit tests do not establish a visual browser check. Documentation
checks do not establish runtime behavior. Measure tokens/latency only when a real measurement
was made; never report an absent usage field as zero cost.

## Review and delivery

Follow [git-pr-workflow](../../../.claude/skills/git-pr-workflow/SKILL.md). Before any PR, including
Draft and documentation-only, an independent `bytan-code-reviewer` uses
[code-review](../../../.claude/skills/code-review/SKILL.md). It inspects committed changes, tracked
working changes and all relevant new files against the actual PR base.

Fix Blocker and Required findings and obtain an affected re-review. The reviewer cannot be an
author of the reviewed implementation. Preserve review evidence and actual checks in the PR body.
Only include task files in the commit. A human reviews and merges; agents never merge or push to
`main`. Do not change Jira or claim a board state for this direct request.
