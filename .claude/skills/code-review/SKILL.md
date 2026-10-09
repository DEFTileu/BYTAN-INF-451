---
name: code-review
description: Independently review a BYTAN diff against live Jira acceptance criteria before creating any PR, including Draft, and again after relevant changes before handover.
---

# Code review — BYTAN

## Required gate

Every PR, including Draft and documentation-only PRs, requires this skill **before creation**.
The orchestrator delegates the pass to `bytan-code-reviewer`; an implementer never reviews or
approves their own work. The pass does not replace human review or authorize a merge.

Read `CLAUDE.md`, the live Jira issue (including criteria and comments), and `qa-gate`. For a
direct no-Jira task, use the human's request as the acceptance criteria and make no Jira calls.
Load `api-contract` and the relevant implementation skills only for layers touched by the diff.

Review the entire proposed change against the intended PR base:

- Resolve the base ref and record its SHA, the branch HEAD, and `git status --short`.
- Read `git diff <base>...HEAD` for committed changes, `git diff HEAD` for tracked working-tree
  changes, and inspect every relevant untracked file individually. A pre-commit review must
  include new files; `git diff` alone omits them.
- Check the surrounding code and applicable tests, then map each acceptance criterion to evidence.
  For process/docs changes, check links and delivery ordering across all callers.
- Report findings using the format below. The implementer fixes Blocker and Required findings,
  runs affected checks, and obtains another independent pass on the resulting diff before creation.
- Record the reviewer, reviewed base/HEAD and working-tree state, verdict, findings and actual
  check results in the PR body. If changes or a base update invalidate the review, repeat the
  affected review before creation or marking an existing PR ready.

Draft status never waives a Blocker or Required finding. Resolve them before creating the PR.
Never call an unrun check PASSED.

## Report format

Group findings by severity and say what would have to be true for the finding to be wrong:

| Severity | Meaning |
|---|---|
| **Blocker** | must not merge — wrong behaviour, breaks the contract, leaks data, violates a hard invariant, or the acceptance criteria are not met |
| **Required** | must be fixed before merge but the approach is sound — missing test, missing UI state, missing migration, unclear naming at an API boundary |
| **Suggestion** | the author may decline — style, a cleaner factoring, a follow-up issue |

Anchor every finding to `path:line`. State the concrete failure — inputs or state → wrong result —
not "this could be improved". If you cannot name the failure, it is a Suggestion at most.

Finish with an explicit verdict: **approve**, **approve with required changes**, or
**request changes**.

## Checklist

**Acceptance criteria.** Walk each one and say where in the diff it is satisfied. An unmet
criterion is a Blocker. A criterion the diff quietly reinterpreted is a Blocker.

**Architecture fit.**
- Business rules in routers → Blocker. Domain logic must sit in `app/domain/`.
- `app/domain/` importing SQLAlchemy, FastAPI, `app/ai/`, network, clock or randomness → Blocker.
- SDU response shapes understood anywhere but `app/repositories/sdu/` → Blocker.
- Eligibility, conflict or scoring logic computed in TypeScript → Blocker.

**API contract.**
- Schema or route change without a regenerated client in the same PR → Blocker.
- Hand-edited file under `frontend/src/api/generated/` → Blocker.
- Frontend re-declaring a server DTO instead of importing the generated type → Required.
- A breaking change not called out in the PR description → Required.
- Missing explicit `operation_id`, wrong status code, or a domain "no" returned as an HTTP error →
  Required.

**Data model.** Model change without an Alembic migration → Blocker. A migration that is not
reversible, or that autogenerate clearly got wrong (rename seen as drop+add) → Blocker.

**Tests.** New domain logic without unit tests → Blocker. Boundary cases absent (back-to-back slots
that do not overlap, exactly-full section, empty candidate set, prerequisite cycle) → Required.
Tests that assert implementation rather than behaviour → Suggestion. A test that needs live SDU
access or a live model call to pass → Blocker.

**AI changes.**
- A domain rule moved into a prompt → Blocker.
- A tool without typed input/output, or without the four-way status → Blocker.
- A prompt, tool or orchestration change with no new eval case → Required.
- Identifying student data reachable by a prompt, tool argument, log or trace → Blocker.
- The assistant able to state a course, section or verdict fact not present in a tool result →
  Blocker.

**UI changes.** Missing a state that can occur (loading, empty, error, disabled, validation) →
Required. Conflict or lock signalled by colour alone → Blocker (accessibility). Hard-coded colour
instead of a token, or a duplicate primitive → Required. Missing label, lost focus ring, or a
`<div>` used as a button → Required.

**Security and privacy.** Any credential, cookie, token, `.env`, real student ID, name or
un-anonymized transcript data in the diff → Blocker, and say exactly which file and line. Anything
that could submit a registration to the live SDU portal → Blocker.

**Scope creep.** Files changed that the issue does not need, unrelated reformatting, a new
dependency without justification, a redesign nobody asked for → Required, with the suggestion to
split it into its own Jira issue.

## What not to do

Do not rewrite the code. Do not approve because the diff is small. Do not post your findings as the
PR's formal review — they go to the implementer, who fixes the blockers before `@DEFTileu` is asked
to look. Do not move the Jira issue; the implementer owns its status. Never merge to `main`.
