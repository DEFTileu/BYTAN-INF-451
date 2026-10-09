---
name: jira-lifecycle
description: How BYTAN issues move through Jira — the live workflow, when to transition, when to comment, blockers, and what an agent may never touch. Use before any Jira read or write.
---

# Jira lifecycle — BYTAN

Jira is **the** board: status, assignee, blockers, progress, implementation notes. Trello was
dropped on 2026-09-18 — there is one board now, and it is this one. The graded course backlog is
still the Google user-story sheet; Jira does not replace it.

## If the Atlassian MCP is not connected

For Jira-backed work, stop the Jira-specific action and say the connector is missing. Do not infer
issue state from the repository, a branch name or an earlier message. A wrong board state is worse
than no board state: the team schedules against it.

Direct user requests without an issue key, or requests to work without Jira, use the no-Jira path
in `CLAUDE.md`. Implement from the request, make no Jira calls or state claims, and keep the PR and
independent review gates. Missing Atlassian MCP alone must not block that implementation.

For Jira-backed work, tell the developer to add the Atlassian connector in their Claude client,
and verify it by reading `BYTAN-1`.

- Site: `https://bytan.atlassian.net` — cloud id `4cbfa635-0f07-4de9-aa89-6d8df8f60120`
- Project: `BYTAN`, key `BYTAN`
- Issue types: `Эпик` (epic), `Задача` (task), `Feature`, `Subtask`. There is no `Story` type —
  user stories are `Задача` with the summary `#<story-id> <title>`.

## Never invent state

Before any mutation: read the live issue, and read its available transitions. Transition ids are
per-project and can change — do not hard-code the table below without checking.

Live workflow as of 2026-09-18:

| Status | Transition id | Transition name |
|---|---|---|
| `К выполнению` | `11` | К выполнению |
| `В работе` | `21` | В работе |
| `В процессе проверки` | `31` | In Review |
| `Тестирование` | `41` | TESTING |
| `Готово` | `51` | Готово |

All five are global transitions — any status can reach any other.

## When to transition

| Event | Transition |
|---|---|
| Implementation actually begins | `К выполнению → В работе` |
| Draft PR opened | **nothing** — a draft is not review |
| PR marked ready for review | `→ В процессе проверки` |
| Review requests changes | `→ В работе` |
| Code review approved | `→ Тестирование` |
| QA or an acceptance criterion fails | `→ В работе` |
| QA passes **and** the PR is merged | `→ Готово` |

`Готово` requires a merged PR. Writing code is not done. Opening a PR is not done. An approval is
not done. See `qa-gate`.

## When to comment

Comment on meaningful events only: work started, a blocker, PR ready (with the URL), a scope
change with its reason, a QA result, completion. Do **not** comment after every command, file edit
or commit — a wall of bot noise makes the issue unreadable for the humans who are graded on it.

A good comment is three lines: what changed, what it means for the issue, what happens next.

## Blockers

There is no dedicated Blocked status. So:

1. keep the issue in `В работе`;
2. add the label `blocked`;
3. comment with the **exact** blocker and the specific action that would unblock it, addressed to
   a named person;
4. remove the label and comment again when it is resolved.

"Blocked on backend" is not a blocker report. "Blocked: `/api/v1/courses` does not return
`free_seats`; needs a schema change — backend issue required, @Toleubek" is.

## Scope

- Only the **currently assigned issue** may be transitioned or commented on automatically.
- Never move an unrelated issue, never bulk-transition because a process rule changed, never
  renumber issues, never rewrite a description's scope without a documented reason and a comment
  saying who decided.
- Never mark someone else's issue done.
- Creating an issue: only when the work genuinely does not belong to an existing one. Search first.
  One issue for one piece of work — do not spawn a family of setup tickets.

## Linking to Git

The Jira key is the join between the tracker and the code, so it appears in the branch name, every
commit and the PR title:

```text
story/BYTAN-16-sdu-data-adapter
BYTAN-16 feat: add SDU adapter
[BYTAN-16] Add SDU data adapter
```

See `git-pr-workflow`.

## Definition of Ready

Before starting a normal story, all of these must hold. If one does not, comment and stop rather
than guessing:

- the issue exists and its summary and description are understandable;
- acceptance criteria exist, or follow from the authoritative story artifacts without inventing
  scope;
- ownership is known;
- dependencies and blockers are known;
- required design and API assumptions are known.
