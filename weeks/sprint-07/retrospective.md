# Project retrospective — awaiting the team

The project retrospective has not been held. The table is for the Scrum Master to fill in.
Observed facts below come from the repository. They are not opinions of teammates or decisions
already agreed.

| Team record | To complete |
| --- | --- |
| Date and attendees | TODO(team) |
| What helped delivery | TODO(team) |
| What delayed delivery | TODO(team) |
| What we would do differently | TODO(team): action, owner |

## Observed facts to discuss

**Uneven pace.**

- Sprint 2 had 57 changes; Sprint 4 had 13.
- No commits landed on 02–05.10 or 16–24.10.

**The rewrite in Sprint 5** replaced the server and the UI. It made Sprint 6’s planner possible.
Was it the right time?

**Sprint packages**

- `weeks/` has packages for Sprints 2, 3 and 7; Sprints 1 and 4–6 have none.
- The Sprint 3 package was merged on 27.09, inside the Sprint 2 window.
- Only one lecture is processed in `docs/lectures/`.

**Contribution in Git.** Most commits are under one author. Discuss how work outside Git
(product decisions, QA, documents, presentation) is recorded and credited.

**Stories not built:** Advisor review (#23) and Admin (#25). Was cutting them the right call?

**Documents fell behind the code:**

- `HANDOFF.md`;
- `docs/architecture.md`;
- `docs/design-system.md`.

**What worked:**

- the rule “deterministic services decide, the model explains”;
- one branch and one PR per change, with a review, for 130 of 151 changes. The 21 exceptions
  include the whole Sprint 5 rewrite (14 direct commits on 12.11). Since then, every change has
  had a PR, apart from 4 commits on 17.11;
- a merge that deploys at once.

Do not turn these prompts into “the team agreed” until the team has discussed and recorded it.
