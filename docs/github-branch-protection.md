# GitHub branch protection for `main`

Repository: <https://github.com/DEFTileu/BYTAN-INF-451>

The rule "no direct change to `main`" is written in `CLAUDE.md`, reminded by
`.claude/hooks/guard-git.sh`, and **actually enforced here**. A hook only runs on a machine that
has it; a branch protection rule runs on GitHub for everyone, including us at 2 a.m. before a
hand-in.

## Who applies this

A repository **admin** — currently the repo owner, Tileuzhan Sairanbek (`@DEFTileu`). Team members
and agents have `push` but not `admin`, so they cannot set this and must not be asked to try.

`Settings → Branches → Add branch ruleset` (or *Branch protection rules*), target branch `main`.

## Required settings

| Setting | Value | Why |
|---|---|---|
| Require a pull request before merging | ✅ | the one rule everything else supports |
| Required approvals | **1** | five students; two is friction, zero is no review |
| Dismiss stale approvals when new commits are pushed | ✅ | an approval describes a diff, not a branch |
| Require review from Code Owners | ✅ | routes the PR to the person who owns that area (`.github/CODEOWNERS`) |
| Require status checks to pass | ✅ | see the list below |
| Require branches to be up to date before merging | ✅ | `main` stays green, not "green when it was branched" |
| Require conversation resolution before merging | ✅ | a review comment is not closed by ignoring it |
| Block force pushes | ✅ | shared history is not rewritten |
| Restrict deletions | ✅ | `main` cannot be deleted |
| Allow bypass | **nobody** | including admins — if the rule can be skipped under pressure, it will be |
| Require signed commits | optional | nice, but it will cost the team an evening of GPG setup |

### Required status checks

Add these once each workflow has run at least once on a PR (GitHub only lists checks it has seen):

```text
frontend      (from .github/workflows/frontend-ci.yml)
backend       (from .github/workflows/backend-ci.yml)
api-contract  (from .github/workflows/backend-ci.yml)
```

Both workflows are path-filtered and emit a skipped-but-successful job when their paths are
untouched, so a docs-only PR is not blocked waiting for a check that will never start.

## Merge settings

`Settings → General → Pull Requests`:

- ✅ Allow squash merging — **default**; the squash commit keeps the PR title, so `BYTAN-<n>`
  survives into `main`'s history
- ❌ Allow merge commits
- ❌ Allow rebase merging
- ✅ Automatically delete head branches after merge

## Also enable

`Settings → Code security`:

- ✅ Secret scanning
- ✅ Push protection for secrets — blocks a credential at push time, before it is in history
- ✅ Dependabot alerts

This matters more than usual here: the project touches real SDU registration data
(`docs/project-brief.md`).

## Verifying it works

From a clean clone, on `main`, an empty commit pushed straight to the branch must be **rejected by
the remote**:

```text
git commit --allow-empty -m "test"
git push               # → remote: Changes must be made through a pull request
```

If it succeeds, protection is not on — fix it before the next hand-in.

## When protection blocks something legitimate

It usually does not. If `main` is genuinely broken and a fix cannot wait for a review, the answer
is still a PR — approved fast, by a human who read it. Do not disable the ruleset "just for this
one". Turning it off is the change most likely to be forgotten in the on position.
