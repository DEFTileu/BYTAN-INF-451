---
name: qa-gate
description: BYTAN's Definition of Ready and Definition of Done, the verification checklist, and how to report check results honestly. Use before starting a story and before marking anything ready for review or done.
---

# QA gate — BYTAN

Two gates: one before work starts, one before work is called finished.

## Definition of Ready

Before implementing a normal story, all of these must hold:

- [ ] the Jira issue exists;
- [ ] summary and description are understandable;
- [ ] acceptance criteria exist **or can be derived** — see the ladder below;
- [ ] ownership is known;
- [ ] dependencies and blockers are known;
- [ ] required design and API assumptions are known.

For a direct no-Jira task, use the request and codebase for scope and acceptance criteria. The Jira
issue, ownership, transitions, and Jira-specific evidence do not apply; do not infer them. All
implementation, verification, review, PR and human-merge gates still apply.

### The acceptance-criteria ladder

Most BYTAN issues from sprint 3 onward carry `QA test: TODO(team) — create the "User Story N" /
"USNQATest" tabs` instead of criteria. Treating that as a hard stop would block nearly every task,
so work down this ladder and use the first rung that applies:

1. **Given/When/Then in the issue or the user-story sheet.** Sprint 1–2 stories have these in
   full. Use them verbatim — they are the graded artifact.
2. **The story description plus its stated pre-requirements.** "As a student I want overlapping
   sections flagged so I do not register into a clash" already fixes the behaviour; the
   `Pre-Requirements` row fixes the starting state.
3. **The success criteria in `docs/project-brief.md`.** Several issues point at them directly —
   "every course correctly marked eligible or locked, with the missing prerequisite named" is an
   acceptance criterion.
4. **The engine's existing contract.** If the domain function and its tests already exist, the
   criteria are what they guarantee.

Derived criteria are **written down before implementation starts**: post them as a Jira comment,
say plainly that they were derived and from which rung, and proceed. That gives the Product Owner
something concrete to correct instead of a silent assumption, and it leaves a record for the QA
tab the team still owes.

### What still blocks

The ladder covers gaps in *documentation*. It does not cover gaps in *decisions*. Stop and ask
when implementing would mean inventing:

- what a screen should do, when no rung says;
- a rule with a number in it that no source states — a credit limit, a weight, a threshold,
  a retention period;
- which of two incompatible behaviours is wanted;
- anything that changes product scope or a published contract.

Comment on the issue naming the specific choice and who should make it, then stop. A guessed
product decision that survives into the demo is worse than a day of delay — and at a defence, "the
agent chose it" is not an answer anyone on the team can give.

## Definition of Done

A story is Done only when every applicable item is true:

- [ ] implementation complete;
- [ ] code is on the issue branch, or a `codex/` branch for direct no-Jira work;
- [ ] independent `bytan-code-reviewer` used `code-review` before PR creation (including Draft),
      covered the final diff, and Blocker and Required findings were resolved;
- [ ] PR exists and its template is filled honestly;
- [ ] review approved (and `bytan-code-reviewer` ran before the human review);
- [ ] required CI passes;
- [ ] relevant tests pass;
- [ ] AI evals pass, for any change to AI behaviour;
- [ ] course QA / Given-When-Then scenarios pass where the story requires them;
- [ ] the API client was regenerated if the contract changed;
- [ ] a migration is included if the data model changed;
- [ ] documentation updated;
- [ ] no unresolved blocker;
- [ ] **PR merged to `main` by a human**;
- [ ] Jira moved to `Готово`.

Writing code is not Done. Opening a PR is not Done. An approval is not Done.

## Verification before marking a PR ready

Run the checks that apply. These are exactly what CI runs — running them locally first is faster
than a red PR.

```bash
# frontend
cd frontend && npm run lint && npm run typecheck && npm test && npm run build

# backend
cd backend && ruff check . && ruff format --check . && pytest

# API contract
make api && git diff --exit-code     # must be clean

# AI evals (no live model call)
cd backend && pytest app/ai/evals -m "not live_llm"
```

## Reporting results — the rule that matters most

Use exactly three words, and mean them:

| Word | Meaning |
|---|---|
| `PASSED` | you ran it and it succeeded |
| `FAILED` | you ran it and it failed — paste the output |
| `NOT RUN` | you did not run it — say why |

**Never describe an unrun check as passed.** Never check a PR template box for a check you skipped.
A `FAILED` you reported costs an hour; a `PASSED` you invented costs the sprint demo and the team's
trust in every future report you write.

If a check cannot run in your environment (no Docker, no Node, no network), say `NOT RUN` and name
the reason. That is a complete, honest answer.

## Course QA scenarios

The graded user-story template carries a `QATest` column pointing at a `USNQATest` tab with
Given/When/Then scenarios (`docs/story-template.md`). For a story that has them, run them and
record the real outcome in the sprint deliverable. If a scenario does not pass, say so with the
output — a green cell nobody verified is an academic-integrity problem, not a formatting one.
