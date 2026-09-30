# Sprint 2 retrospective — awaiting the team

The retrospective has not been recorded. The entries below are prompts and observed engineering
facts, not opinions attributed to teammates or decisions already agreed.

| Team record | To complete |
| --- | --- |
| Date and attendees | TODO(team) |
| What helped delivery | TODO(team): cite a concrete event and its effect |
| What delayed delivery | TODO(team): distinguish dependency, review and implementation delays |
| What to change | TODO(team): agreed action, owner and verification date |
| Action from the previous retrospective | TODO(team): confirm the Sprint 1 record and actual outcome |

## Observations to discuss

These are facts gathered while preparing the hand-in. What they mean is for the team to decide.

**The deliverable was written last, not alongside.** Sprint 2's stories were merged between
2026-09-24 and 2026-09-30. This package was written on 2026-10-01, the day before the recorded
deadline. The Sprint 3 package was written on 2026-09-27 — before this one. Sprint 3 is fully
`Готово` in Jira, including its own hand-in BYTAN-42, while Sprint 2's hand-in was still open.
Worth discussing: what makes the code get done and the deliverable not, given the hand-ins carry
25% of the grade against the final project's 20%.

**Sprint 1's package is not on `main` either.** It exists only on the unmerged branch
`docs/BYTAN-40-sprint-01-hand-in`, so `weeks/` currently holds no `sprint-01` directory. Two of
seven hand-ins are therefore unsubmitted or unmerged. Discuss who owns getting a deliverable merged
once it is written, and whether "written" is being mistaken for "delivered".

**The declared drop candidate is the story that slipped.** BYTAN-41 said that if the sprint slipped,
story #8 would be dropped before the adapter or the data model. #8 is the one story that has not
merged as of 2026-10-01; its PR is open and could still land. The plan anticipated which story
would be last — discuss whether that reflects an actual decision taken during the sprint or
something that simply happened.

**Story #8 shipped in two halves, and only one of them landed.** Its server contract merged on
2026-09-30; the interface was opened as PR #54 about eleven hours later and is still unmerged. The
gap in time is small, but a backend that no screen uses is not visible to a student and not
demonstrable. The board understated it rather than overstating it: the merged contract made the
work look landed on GitHub while BYTAN-19 still read `К выполнению` until the night of
2026-09-30. Discuss whether a story should count as started when only one layer is in progress.

**A stale local checkout misled the initial assessment of #8.** The working copy was 47 commits
behind `origin/main`, so the already-merged filter contract looked absent. Discuss a habit of
fetching before judging what exists.

**Jira lags reality in both directions.** EPIC BYTAN-9 is still `К выполнению` with four of its
seven children `Готово`, and BYTAN-19 carried a `needs-assignee` label for six days after it was
assigned. Discuss who checks the board against `main` and when.

**The lecturer question is still unanswered.** BYTAN-41 made "ask whether real SDU registration
data is acceptable" due this sprint. It remains an open question at `docs/project-brief.md:118`.
This one has a deadline effect: if the answer is no, the fixture-only path stops being a
convenience and becomes the only path.

## Suggested process discussion

The hand-in is the graded artifact, not the merge. Discuss whether a sprint's deliverable should be
opened as a draft at sprint start and filled as stories land, rather than assembled at the end from
memory and git history.

Do not convert these prompts into "the team agreed" until the team has discussed and recorded it.
