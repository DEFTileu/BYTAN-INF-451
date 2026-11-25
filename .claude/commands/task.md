---
description: Take a BYTAN task to a reviewable PR, keeping Jira current when linked
argument-hint: BYTAN-21 | "what the developer asked for"
---

Run the BYTAN delivery pipeline for: **$ARGUMENTS**

You are the orchestrator. You route the implementation to the right subagent, verify, open the PR
and merge it once the checks pass and the independent review is clean. For Jira-backed work,
resolve the issue and keep Jira current. A direct request without an issue key follows the no-Jira
path in `CLAUDE.md`; missing Atlassian MCP does not block it.
A merge to `main` is a production deploy (`CLAUDE.md` §5).

Work through the steps in order. Do not skip a step because the task looks small; the steps exist
because each one has been skipped before and cost a sprint. Report at the end using the template
at the bottom.

---

## 0 — Preflight

For Jira-backed work, check the Atlassian MCP tools are available. If they are not: say so, tell
the developer to connect the Atlassian connector, and stop the Jira action. Never guess issue
state. For a direct no-Jira request, skip this check.

Then confirm the working tree is clean and `main` is up to date:

```bash
git status --short
git fetch origin
```

Uncommitted changes that are not yours: stop and ask.

## 1 — Resolve the issue

**If `$ARGUMENTS` is a Jira key** (`BYTAN-21`): read it live — summary, description, status,
assignee, labels, parent, comments.

**If `$ARGUMENTS` is free text without a Jira key**: use the user's request as the task and
acceptance criteria. Do not search Jira, invent an issue key or claim board state. If the user
specifically asks to link the work to Jira, search Jira first (`project = BYTAN AND text ~ "..."`).
Then, for Jira-linked work:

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
  For Jira-backed work, if you derived them, post them as a Jira comment marked as derived and name
  the source.
- **A product decision would have to be invented** → ask the user and stop dependent work. For
  Jira-backed work, also comment on the issue. A guessed product decision that
  survives to the demo is worse than a day of delay.

For Jira-backed work, also check the issue is not already `В работе` under someone else's name.
If it is, ask before taking it.

## 3 — Start work

For Jira-backed work, transition `К выполнению → В работе` (read the live transitions; do not
hard-code ids). Direct no-Jira work has no transition.

Branch from an up-to-date `main`:

```bash
git checkout main && git pull --ff-only
git checkout -b <type>/BYTAN-<n>-<short-kebab-title>
```

`<type>` is `story`, `bugfix` or `chore`. For direct no-Jira work, use a `codex/<short-title>`
branch from updated `main` instead. Do not invent a key.

For Jira-backed work, post one short Jira comment: work started, branch name. That is the last
Jira write until the PR is open — do not narrate every commit.

## 4 — Route to the right agent

Decide from the paths the task will touch, and run them **in this order**. For Jira-backed work,
each agent reads the live issue itself; hand it the key. For direct no-Jira work, pass the user's
request and acceptance criteria.

| Condition | Agent | Produces |
|---|---|---|
| A substantial new screen or flow | `bytan-product-designer` | the spec in the Jira issue, or `docs/design/<short-title>.md` for direct no-Jira work |
| Anything under `backend/` except `app/ai/` | `bytan-backend-engineer` | schemas, routes, services, domain, migration, `make api` |
| Anything under `backend/app/ai/` | `bytan-ai-ml-engineer` | tools, prompts, orchestration, evals |
| Anything under `frontend/` | `bytan-frontend-engineer` | UI against the generated client |

Rules that make the order matter:

- **Design before frontend.** A screen without a spec gets rebuilt.
- **Backend before frontend on any contract change.** The frontend needs the generated client to
  exist. If the backend implementation is not ready, land the Pydantic schema plus a route that
  returns fixture data first — the frontend needs the *schema*, not the logic.
- **One task, one branch, one PR**, even across three agents. Jira-backed tasks also map to one
  issue. Split by layer in the commits, not in the branches.
- A second concern discovered mid-work becomes a separate task and PR; Jira-backed work also gets a
  separate issue. Do not widen the branch.

## 5 — Verify

Run what CI runs. Do not report a check you did not run.

```bash
make check          # backend ruff + pytest, frontend lint/format/typecheck/test/build
make api            # only if the contract changed — inspect and commit the generated client
git diff --check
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

Follow `git-pr-workflow`. For Jira-backed work, commit as `BYTAN-<n> <type>: <what changed>`;
for direct no-Jira work use `<type>: <what changed>`. Push, then open a PR. Jira-backed example:

```bash
gh pr create --draft --base main \
  --title "[BYTAN-<n>] <summary>" \
  --body-file <filled template> \
  --reviewer DEFTileu
```

Fill `.github/pull_request_template.md` honestly — an unchecked box is information, a box checked
for a check you skipped is a lie that costs the team a broken `main`.
For direct no-Jira work, use a descriptive PR title without a key and put `N/A — worked without
Jira` in the Jira / request section. If the PR author is `DEFTileu`, GitHub cannot assign that
same account as reviewer; leave the reviewer unset and report the team's reviewer gap.

If changes after the pre-review invalidate its evidence, repeat the affected independent review
and resolve Blocker and Required findings before creation or handover.

## 8 — Hand over

```bash
gh pr ready
```

For Jira-backed work, then transition `→ В процессе проверки` and post one comment carrying

- the PR URL,
- what was built, in three lines,
- the check results, using `PASSED` / `FAILED` / `NOT RUN`,
- anything that needs a human.

Then merge: squash merge the PR (`gh pr merge --squash --delete-branch`) once every check is
`PASSED` and the independent review has no open Blocker or Required finding. After the merge, check
`/health` and one affected authenticated endpoint on production. For Jira-backed work, moving the
issue to `Готово` stays a separate, deliberate step (`/done`), not part of this command.

## Review round trips

If the reviewer requests changes: fix on the same branch as new commits (never force-push a
reviewer's context away) and reply to each thread. For Jira-backed work, transition back to
`В работе` first, then `→ В процессе проверки` after fixes.

---

## Report back in this shape

```text
Issue      BYTAN-<n> — <summary> (status: <live status>) | N/A — no Jira
Criteria   <given / derived-and-posted>
Branch     <name>
Agents     <which ran, in order>
Changed    <the files that matter, not all of them>
Checks     backend <PASSED|FAILED|NOT RUN> · frontend <...> · evals <...> · contract <...>
Review     <blockers found and fixed by bytan-code-reviewer>
PR         <url> — ready for review; reviewer assignment if possible
Needs you  <decisions, blockers, or "nothing">
```

## Never

- push to `main`, force-push it, or merge your own PR;
- move an issue that is not the one you are working on;
- mark anything `Готово` before the PR is merged;
- check a verification box for a check you did not run;
- invent a product decision to keep the pipeline moving.
