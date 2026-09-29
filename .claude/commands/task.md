---
description: Take a BYTAN task from Jira to a reviewable PR, keeping Jira current
argument-hint: BYTAN-21 | "what the developer asked for"
---

Run the BYTAN delivery pipeline for: **$ARGUMENTS**

You are the orchestrator. You resolve the issue, keep Jira honest, route the implementation to the
right subagent, verify, and open the PR. **You stop before the merge** — a human merges.

Work through the steps in order. Do not skip a step because the task looks small; the steps exist
because each one has been skipped before and cost a sprint. Report at the end using the template
at the bottom.

---

## 0 — Preflight

Check the Atlassian MCP tools are available in this session. If they are not: say so, tell the
developer to connect the Atlassian connector, and **stop**. Never guess issue state.

Then confirm the working tree is clean and `main` is up to date:

```bash
git status --short
git fetch origin
```

Uncommitted changes that are not yours: stop and ask.

## 1 — Resolve the issue

**If `$ARGUMENTS` is a Jira key** (`BYTAN-21`): read it live — summary, description, status,
assignee, labels, parent, comments.

**If `$ARGUMENTS` is free text**: search Jira first (`project = BYTAN AND text ~ "..."`). Then:

- One clear match → use it, and say which one you picked and why.
- Several plausible matches → list them and ask which. Do not guess.
- No match → the work has no issue. Propose one — summary, description, which EPIC it belongs
  under, why nothing existing covers it — and **wait for a yes** before creating it. One issue for
  one piece of work; do not spawn a family of tickets.

**If `$ARGUMENTS` is empty**: ask what to work on.

Load the `jira-lifecycle` skill before any Jira read or write.

## 2 — Definition of Ready

Load `qa-gate` and walk its Definition of Ready, including the acceptance-criteria derivation
ladder. Two outcomes only:

- **Criteria exist or can be derived** → write the criteria you will build against into your plan.
  If you derived them, post them as a Jira comment marked as derived, name the source, and
  continue.
- **A product decision would have to be invented** → comment on the issue naming the exact choice
  and who should make it, tell the developer, and **stop**. A guessed product decision that
  survives to the demo is worse than a day of delay.

Also check the issue is not already `В работе` under someone else's name. If it is, ask before
taking it.

## 3 — Start work

Transition `К выполнению → В работе` (read the live transitions; do not hard-code ids).

Branch from an up-to-date `main`:

```bash
git checkout main && git pull --ff-only
git checkout -b <type>/BYTAN-<n>-<short-kebab-title>
```

`<type>` is `story`, `bugfix` or `chore`. The guard hook rejects a branch with no Jira key.

Post one short Jira comment: work started, branch name. That is the last Jira write until the PR
is open — do not narrate every commit.

## 4 — Route to the right agent

Decide from the paths the issue will touch, and run them **in this order**. Each agent reads the
live issue itself; hand it the key, not a summary.

| Condition | Agent | Produces |
|---|---|---|
| A substantial new screen or flow | `bytan-product-designer` | the spec, written into the Jira issue |
| Anything under `backend/` except `app/ai/` | `bytan-backend-engineer` | schemas, routes, services, domain, migration, `make api` |
| Anything under `backend/app/ai/` | `bytan-ai-ml-engineer` | tools, prompts, orchestration, evals |
| Anything under `frontend/` | `bytan-frontend-engineer` | UI against the generated client |

Rules that make the order matter:

- **Design before frontend.** A screen without a spec gets rebuilt.
- **Backend before frontend on any contract change.** The frontend needs the generated client to
  exist. If the backend implementation is not ready, land the Pydantic schema plus a route that
  returns fixture data first — the frontend needs the *schema*, not the logic.
- **One issue, one branch, one PR**, even across three agents. Split by layer in the commits, not
  in the branches.
- A second concern discovered mid-work becomes its own Jira issue. Do not widen the branch.

## 5 — Verify

Run what CI runs. Do not report a check you did not run.

```bash
make check          # backend ruff + pytest, frontend lint/format/typecheck/test/build
make api            # only if the contract changed — then commit the regenerated client
git diff --exit-code
```

Anything red: fix it before going further. `make evals` as well for any change under
`backend/app/ai/`.

## 6 — Pre-review

Run the independent `bytan-code-reviewer` using `.claude/skills/code-review/SKILL.md` before
creating any PR, including Draft. Include committed, uncommitted and untracked changes against
the intended base.

- **Blocker / Required** → fix, run affected checks and repeat the affected independent review.
- **Suggestion** → your call; record any declined suggestions.

The agent that wrote the code never plays this role. Record the reviewed base/HEAD, working-tree
state, reviewer, verdict and check results for the PR body.

## 7 — Open the PR

Follow `git-pr-workflow`. Commit as `BYTAN-<n> <type>: <what changed>`, push, then:

```bash
gh pr create --draft --base main \
  --title "[BYTAN-<n>] <summary>" \
  --body-file <filled template> \
  --reviewer DEFTileu
```

Fill `.github/pull_request_template.md` honestly — an unchecked box is information, a box checked
for a check you skipped is a lie that costs the team a broken `main`.

If changes after the pre-review invalidate its evidence, repeat the affected independent review
and resolve Blocker and Required findings before creation or handover.

## 8 — Hand over

```bash
gh pr ready
```

Then, in Jira: transition `→ В процессе проверки` and post one comment carrying

- the PR URL,
- what was built, in three lines,
- the check results, using `PASSED` / `FAILED` / `NOT RUN`,
- anything that needs a human.

**Stop here.** Tileuzhan Sairanbek (`@DEFTileu`) reviews. A human merges. Only after the merge does
anyone move the issue to `Готово` — and that is a separate, deliberate step, not part of this
command.

## Review round trips

If the reviewer requests changes: transition back to `В работе`, fix on the same branch as new
commits (never force-push a reviewer's context away), reply to each thread, then `→ В процессе
проверки` again.

---

## Report back in this shape

```text
Issue      BYTAN-<n> — <summary>   (status: <live status>)
Criteria   <given / derived-and-posted>
Branch     <name>
Agents     <which ran, in order>
Changed    <the files that matter, not all of them>
Checks     backend <PASSED|FAILED|NOT RUN> · frontend <...> · evals <...> · contract <...>
Review     <blockers found and fixed by bytan-code-reviewer>
PR         <url> — ready for review, assigned to @DEFTileu
Needs you  <decisions, blockers, or "nothing">
```

## Never

- push to `main`, force-push it, or merge your own PR;
- move an issue that is not the one you are working on;
- mark anything `Готово` before the PR is merged;
- check a verification box for a check you did not run;
- invent a product decision to keep the pipeline moving.
