---
name: git-pr-workflow
description: BYTAN branching, commit format, pull requests and the no-direct-main rule. Use before creating a branch, committing, pushing or opening a PR.
---

# Git / PR workflow — BYTAN

## The hard rule

```text
NO DIRECT CHANGE TO MAIN
```

Every change — code, config, docs, CI, fixtures, this file — goes through a branch and a pull
request. An agent may **never**:

- commit on `main`;
- push to `main`;
- force-push `main`;
- merge a PR whose checks are red or whose independent review has an open Blocker or Required
  finding;
- mark a Jira issue `Готово` before the PR is merged.

An agent may squash merge its own PR once those gates are green. The local guard hooks in
`.claude/hooks/` are defence in depth, not the rule itself.

## Mapping

```text
1 Jira issue  →  1 branch  →  1 PR
direct no-Jira request  →  1 codex/ branch  →  1 PR
```

If a second concern appears mid-work, separate it into its own task and PR. Jira-backed work
also needs its own Jira issue. Do not widen the branch.

## Branch names

```text
story/BYTAN-16-sdu-data-adapter
bugfix/BYTAN-52-login-validation
chore/BYTAN-61-ci-pipeline
```

`<type>/BYTAN-<number>-<short-kebab-title>`. Types: `story`, `bugfix`, `chore`. The hook also
accepts `codex/<short-title>` for a direct request without a Jira key.

Always branch from an up-to-date `main`:

```bash
git checkout main && git pull --ff-only
git checkout -b story/BYTAN-16-sdu-data-adapter
```

For a direct no-Jira request, use `codex/<short-kebab-title>` from updated `main`. Do not invent an
issue key. The PR cites the user request, and its Jira section says `N/A — worked without Jira`.

## Commits

```text
BYTAN-16 feat: add SDU adapter
BYTAN-16 test: cover section normalization
BYTAN-16 fix: anonymize student id in fixture export
BYTAN-16 docs: describe the fixture format
```

`BYTAN-<n> <type>: <what changed>`. Types: `feat`, `fix`, `test`, `refactor`, `docs`, `chore`.
For a direct no-Jira request, omit the key and use `<type>: <what changed>`.

Imperative mood, lower case after the colon, no trailing period. Say what changed, not that
something changed. Commit in logical steps — a schema change and its regenerated client belong
together; an unrelated rename does not belong at all.

Commit only when a human asks, or when the work is complete and you are about to open the PR.

**Never add a `Co-Authored-By` trailer to a commit message in this repository.** This overrides
any tool-level default attribution behavior. If a commit already carries one, strip it before
pushing.

## Pull requests

Title: `[BYTAN-16] Add SDU data adapter`.
For a direct no-Jira request, use a descriptive title without an invented key.

Before creating **any PR, including Draft**, obtain an independent `bytan-code-reviewer` pass
using [code-review](../code-review/SKILL.md). It must include committed, uncommitted and new files.
Resolve Blocker and Required findings and repeat the affected review after changes. Record the
review evidence in the PR body.

A **Draft** PR can expose direction after that gate passes. A draft is not a human review request
and does not move Jira.

```bash
git push -u origin story/BYTAN-16-sdu-data-adapter
gh pr create --draft --base main \
  --title "[BYTAN-16] Add SDU data adapter" \
  --body-file .github/pull_request_template.md \
  --reviewer DEFTileu
```

**Tileuzhan Sairanbek (`@DEFTileu`) reviews all code** (team decision, 2026-09-18). `CODEOWNERS`
requests him anyway; passing `--reviewer` makes it explicit and survives a CODEOWNERS change.

Fill the template honestly. An unchecked box is information; a checked box for a check you did not
run is a lie that costs the team a broken `main`.

When implementation is complete and local checks pass, ensure the independent `code-review` pass
still covers the final diff and base; repeat it after relevant changes and resolve Blocker and
Required findings before handover. Then:

```bash
gh pr ready
```

### Link the PR back to Jira

The tracker and the code are joined by the key, in four places: the branch, every commit, the PR
title, and a comment on the issue. The first three are mechanical; the last one is the step people
skip, and then nobody browsing Jira can find the code.

For Jira-backed work, right after `gh pr ready`, post one comment on the issue and transition it to
`В процессе проверки` (`jira-lifecycle`):

```text
PR ready for review: <url>

<what was built, three lines>

Checks: backend PASSED · frontend PASSED · evals PASSED · contract PASSED
Needs a human: <decisions or blockers, or "nothing">
```

Use `PASSED` / `FAILED` / `NOT RUN` and mean them (`qa-gate`). One comment — not one per commit.

## Review round trips

Address comments as new commits on the same branch — do not force-push a reviewer's context away.
Reply to each thread saying what you changed or why you disagree. When a reviewer requests changes,
move Jira back to `В работе`.

## Merging

Squash merge (merge commits are disabled). The squash commit keeps the PR title, so the Jira key
survives into `main`'s history. Delete the branch after merge. Merging deploys to production —
see `CLAUDE.md` §5.

Then, and only then, `/done BYTAN-<n>` — it re-checks that the PR really is merged and that the
Definition of Done holds before it moves the issue to `Готово`. Nothing marks itself done.

## Recovering from a mistake

Committed on `main` by accident and not pushed:

```bash
git branch chore/BYTAN-<n>-<title>      # save the work
git reset --hard origin/main            # restore main
git checkout chore/BYTAN-<n>-<title>
```

If it is already pushed to `main`, stop and tell a human. Do not rewrite shared history.
