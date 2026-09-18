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
- merge its own PR;
- mark a Jira issue `Готово` before the PR is merged.

A human merges. This is also enforced by GitHub branch protection
(`docs/github-branch-protection.md`) and by the local guard hooks in `.claude/hooks/` — the hooks
are defence in depth, not the rule itself.

## Mapping

```text
1 Jira issue  →  1 branch  →  1 PR
```

If a second concern appears mid-work, it becomes its own Jira issue and its own PR. Do not widen
the branch.

## Branch names

```text
story/BYTAN-16-sdu-data-adapter
bugfix/BYTAN-52-login-validation
chore/BYTAN-61-ci-pipeline
```

`<type>/BYTAN-<number>-<short-kebab-title>`. Types: `story`, `bugfix`, `chore`. An engineering
branch without a Jira key will be rejected by the hook.

Always branch from an up-to-date `main`:

```bash
git checkout main && git pull --ff-only
git checkout -b story/BYTAN-16-sdu-data-adapter
```

## Commits

```text
BYTAN-16 feat: add SDU adapter
BYTAN-16 test: cover section normalization
BYTAN-16 fix: anonymize student id in fixture export
BYTAN-16 docs: describe the fixture format
```

`BYTAN-<n> <type>: <what changed>`. Types: `feat`, `fix`, `test`, `refactor`, `docs`, `chore`.

Imperative mood, lower case after the colon, no trailing period. Say what changed, not that
something changed. Commit in logical steps — a schema change and its regenerated client belong
together; an unrelated rename does not belong at all.

Commit only when a human asks, or when the work is complete and you are about to open the PR.

## Pull requests

Title: `[BYTAN-16] Add SDU data adapter`.

Open a **Draft** PR early when it helps — CI runs, and reviewers can see direction. A draft is not
a review request and does not move Jira.

```bash
git push -u origin story/BYTAN-16-sdu-data-adapter
gh pr create --draft --base main --title "[BYTAN-16] Add SDU data adapter" --body-file .github/pull_request_template.md
```

Fill the template honestly. An unchecked box is information; a checked box for a check you did not
run is a lie that costs the team a broken `main`.

When implementation is complete and local checks pass:

```bash
gh pr ready
```

…then transition Jira to `В процессе проверки` (`jira-lifecycle`), and run
`bytan-code-reviewer` on the diff before a human looks at it.

## Review round trips

Address comments as new commits on the same branch — do not force-push a reviewer's context away.
Reply to each thread saying what you changed or why you disagree. When a reviewer requests changes,
move Jira back to `В работе`.

## Merging

Squash merge, done by a human. The squash commit keeps the PR title, so the Jira key survives into
`main`'s history. Delete the branch after merge. Then, and only then, `Готово`.

## Recovering from a mistake

Committed on `main` by accident and not pushed:

```bash
git branch chore/BYTAN-<n>-<title>      # save the work
git reset --hard origin/main            # restore main
git checkout chore/BYTAN-<n>-<title>
```

If it is already pushed to `main`, stop and tell a human. Do not rewrite shared history.
