# Sprint 3 retrospective — awaiting the team

The retrospective has not been recorded. The entries below are prompts and observed engineering
risks, not opinions attributed to teammates or decisions already agreed.

| Team record | To complete |
| --- | --- |
| Date and attendees | TODO(team) |
| What helped delivery | TODO(team): cite a concrete event and its effect |
| What delayed delivery | TODO(team): distinguish dependency, review and implementation delays |
| What to change | TODO(team): agreed action, owner and verification date |
| Action from the previous retrospective | TODO(team): confirm the previous record and actual outcome |

Suggested discussion: graph storage and validation landed before eligibility UI; frontend work
consumes a generated API contract; locked explanations depend on #10; the credit warning requires
a server summary and coordinated frontend work. Review whether this order reduced rework.

Two stacked PRs (#25, #26) were merged into a feature branch after their parent (#24) had been
squash-merged to `main`. GitHub reported `MERGED`, Jira was moved on, and nobody noticed that the
code never reached `main` until 2026-10-14. Discuss how stacked PRs should be retargeted before the
parent merges and who verifies that a story's commits are on `main` before `/done`. Fixing it
cost two new PRs (#89, #90), a contract regeneration and an independent review, and PR #90
reopened a product decision (credit limits, #79). Count that cost when deciding the rule.

Two more process facts from the fix: both re-land PRs were merged with no GitHub review recorded
and with no GitHub Actions CI run (its last runs are from 2026-10-06), and Vercel blocked their
deployment because the pushing GitHub account is not in the Vercel team, so the frontend only went
live with a later unrelated commit. Discuss who owns CI and the deploy permissions.

Jira status can lag a merged PR. Discuss who checks `/done` after human merge. The repo owner
cannot review their own GitHub PR; agree which teammate provides human review in that case.

Course QA cases are derived proposals with execution pending. Discuss how to assign a rotating
tester and capture failures before the demo. The local workbook also needs manual synchronization
to the shared graded sheet.

Do not convert these prompts into “the team agreed” until the team has discussed and recorded it.
