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
- [ ] acceptance criteria exist, or follow from the authoritative story artifacts (the user-story
      sheet's Given/When/Then tab, `docs/backlog.md`) **without inventing scope**;
- [ ] ownership is known;
- [ ] dependencies and blockers are known;
- [ ] required design and API assumptions are known.

If implementing would mean guessing a product decision, **expose the ambiguity** — comment on the
issue naming the specific choice and who should make it — rather than picking one and hoping. A
guessed product decision that survives into the demo is worse than a day of delay.

## Definition of Done

A story is Done only when every applicable item is true:

- [ ] implementation complete;
- [ ] code is on the issue branch;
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
