# Sprint 4 retrospective — awaiting the team

The retrospective has not been recorded. The entries below are prompts and observed engineering
facts, not opinions attributed to teammates or decisions already agreed.

| Team record | To complete |
| --- | --- |
| Date and attendees | TODO(team) |
| What helped delivery | TODO(team): cite a concrete event and its effect |
| What delayed delivery | TODO(team): distinguish dependency, review and implementation delays |
| What to change | TODO(team): agreed action, owner and verification date |
| Actions from the Sprint 3 retrospective | TODO(team): Sprint 3's retrospective is also unrecorded; confirm what was agreed and what happened |

## Observed facts to discuss

- **Work ran ahead of the sprint plan.** Three of four Sprint 4 stories (#13, #14, #16) were
  merged on 2026-09-30, a month before the Sprint 4 date, while #15's PR was opened and merged
  on 2026-10-28, two days before the Sprint 4 date. Discuss whether the sheet's iteration column still reflects how
  the team plans, and how early work is accounted for in sprint velocity.
- **Owners and authors differ.** The sheet names Alpamys, Bakdaulet and Nurdaulet as owners;
  #42, #44 and #46 were opened and merged by `DEFTileu`. Discuss whether ownership in Jira and the
  sheet should follow who did the work, and who answers for each story at the defence.
- **CI is off.** All GitHub Actions workflows are `disabled_manually`; nothing has run since
  2026-10-06. #42 and #44 had green CI; #46's final head, #91, #97, #98 and #103 rely on local runs.
  The unmerged Sprint 3 refresh (branch `origin/codex/sprint-03-package-refresh`) already asked who
  owns CI and deploy permissions.
- **No human review is recorded.** #42, #44, #46 and #98 were merged by their author with no
  GitHub review; #103 was merged by `DEFTileu` 9 minutes after it was opened, also with no review.
  A UI gap in #103 (alternatives missing on the canvas) was found only afterwards, while taking
  report screenshots, and needed a follow-up PR (#105). Agree who reviews when the repository owner authors a PR.
- **Jira could not be read.** This package and the unmerged Sprint 3 refresh were prepared without
  live Jira (the original Sprint 3 package read it on 2026-09-27). Statuses for
  BYTAN-24–27 are unknown. Agree who keeps the board current and runs `/done` after merges.
- **Agent review caught real defects.** Review Blockers were fixed in #44 (co-requisite chains)
  and #46 (saved preferences unused) before merge, and in #103 (assistant ignored required free
  days) before the PR was opened. In #46 a fix round before review also found that tests had
  been reported passing without being run. Discuss keeping the independent review step.
- **Vercel is still blocked** for commits from `Alpam-tech` (also recorded on the unmerged Sprint 3
  refresh branch).
- **Course QA is still owed.** QA tabs 13–16 are derived proposals, and the workbook still records
  US9QATest–US12QATest as "not executed as course QA". Discuss assigning a rotating tester before
  each demo.

Do not convert these prompts into "the team agreed" until the team has discussed and recorded it.
