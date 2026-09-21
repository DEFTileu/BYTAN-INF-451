---
description: Close a BYTAN issue after its PR is merged — verifies first, then moves it to Готово
argument-hint: BYTAN-21
---

Close out **$ARGUMENTS** now that its work should be merged.

`/task` deliberately stops at review, so nothing ever marks itself done. This is the other half:
it **verifies** the Definition of Done before touching the status, rather than trusting that
someone remembered.

## 1 — Check the Atlassian MCP is available

Not available → say so and stop. Never guess issue state.

## 2 — Find the PR and confirm it is merged

```bash
gh pr list --state merged --search "BYTAN-<n>" --json number,title,mergedAt,mergeCommit
```

- **Not merged** → say so and stop. Review approval is not done. An open PR is not done.
- **Merged** → note the merge commit and carry on.

## 3 — Walk the Definition of Done

Load `qa-gate` and check each applicable item against reality, not against memory:

```bash
gh pr checks <pr>              # CI green on the merged head
git log --oneline main | head  # the squash commit carries BYTAN-<n>
```

- implementation complete and merged to `main`;
- review approved by `@DEFTileu`;
- CI passed;
- API client regenerated if the contract changed;
- migration included if the data model changed;
- documentation updated;
- no unresolved blocker, and the `blocked` label is gone.

Anything unmet → list what is missing, **do not** transition, and stop.

## 4 — Move it

Read the live transitions, then `→ Готово`. Post one closing comment: the merge commit, what
shipped in two lines, and anything the team should know next.

If the issue carries `needs-qa-tab`, `needs-assignee` or another open marker that this work
resolved, remove the label in the same edit. If it does not resolve it, leave it and say so.

## 5 — Report

```text
Issue   BYTAN-<n> — <summary>
PR      #<n>, merged <when>, commit <sha>
DoD     <each item: met / not applicable>
Status  Готово
Left    <anything still open, or "nothing">
```

## Never

- move an issue whose PR is not merged;
- move an issue other than the one named;
- close a `needs-*` label the work did not actually resolve.
