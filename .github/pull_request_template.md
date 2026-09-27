## Jira

https://bytan.atlassian.net/browse/BYTAN-XXX

<!-- Paste the real link. The key also belongs in the branch name, every commit and this title,
     so the tracker and the code stay joined after the squash merge. -->

## What changed

<!-- concise implementation summary -->

## Acceptance Criteria

- [ ] AC 1
- [ ] AC 2

## Verification

<!-- Check a box ONLY if you actually ran it. If you did not, leave it unchecked and say why
     under Notes. A checked box for an unrun check is worse than a red build. -->

- [ ] Frontend checks pass / N/A
- [ ] Backend checks pass / N/A
- [ ] Unit tests pass / N/A
- [ ] Integration tests pass / N/A
- [ ] AI evals pass / N/A
- [ ] Manual QA completed / N/A
- [ ] Given/When/Then scenarios pass / N/A

## Independent pre-creation review

- [ ] `code-review` skill used by an independent `bytan-code-reviewer` before PR creation
- [ ] Blocker and Required findings resolved; review covers the final diff

<!-- Reviewer, base/HEAD SHAs, working-tree state (including new files), verdict, findings and
     actual check results. Repeat affected review after relevant changes. -->

## API / Data Contract

- [ ] No API contract change
- [ ] API client regenerated (`make api`, generated output committed)
- [ ] Migration included if needed
- [ ] Breaking change — described under Notes

## Documentation

- [ ] Updated
- [ ] Not required

## Notes

<!-- risks, known limitations, follow-up work, anything left unchecked above and why -->

---

Reviewer: @DEFTileu. When this merges, run `/done BYTAN-XXX` — nothing marks itself done.
