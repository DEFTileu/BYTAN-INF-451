# Student profile and transcript

Spec for BYTAN-18 (user story #7). Product surface — restrained and dense, not expressive
(`.claude/skills/design-system/SKILL.md`).

## Goal

Let the student see what BYTAN knows about them, so every later verdict — locked course, credit
warning, recommendation — is traceable to data they can check themselves.

## Primary action

None. This screen is read-only: it answers "what does the system think I have done?". Its job is
trust, not a transaction. Editing a transcript is an import step, not a UI action — the student
never types their own grades in (they would stop being evidence).

## Information hierarchy

1. **Who the system thinks you are** — program, study year.
2. **Where you stand** — earned credits, and the per-semester credit limit those credits are
   checked against.
3. **What you have taken** — every attempted course with its grade and pass/fail outcome.
4. **What is missing** — completed codes that are not in this semester's catalog, so a gap is
   visible instead of silently dropped from the credit total.

Earned credits lead because that is the number the credit-limit rule (story #12) and the
recommendation budget (story #17) both consume.

## Which surface

A **workspace surface**, like `/assistant` — not an `AppLayout` page under the navbar.

The profile is opened from the assistant's sidebar and is its only entry today, so it shares that
screen's ambient background and floating-island treatment (`src/styles/workspace.css`, used by
both). Dropping the student into a navbar shell the assistant does not have would read as leaving
the product. It carries its own way back instead: a single back control to the assistant.

Open question for the team: `/courses` still lives under `AppLayout` and has no link to either the
assistant or the profile. The app has two navigation worlds and one of them will have to give —
that is an information-architecture decision, not this story's to make.

## Desktop layout

One island, centred, capped at 52rem — a transcript is a column of short rows, and past that width
the grade drifts so far from the course title that the eye loses the line.

- Island header: back control, screen name, one line naming the data source.
- A summary grid: program and year, then earned credits and credit limit as two figures.
- A transcript section: one row per attempted course — grade chip, title, code, credits, outcome.
- The grade sits in a fixed-width chip at the start of the row, so grades line up into a scannable
  column instead of trailing each title at a different offset.
- The unknown-code notice sits directly above the transcript, not at the top: it qualifies the
  list, so it belongs next to it.

Earned credits and the credit limit are never shown as a ratio or a progress bar: the first is a
lifetime total and the second is per semester, so "28 / 21" would read as an overrun that is not
one.

## Mobile (≥ 360px)

The transcript is a list of stacked rows, never a horizontally scrolling table: title on the first
line, code/grade/credits as a wrapped definition row beneath. Summary figures stack to one column.
The header's supporting line is dropped — at 375px it truncates mid-sentence, which reads worse
than not being there.

## The eight states

| State | Behaviour |
|---|---|
| default | Summary figures and the full transcript list. |
| navigation | One way in (the assistant's sidebar) and one way out (the header's back control). |
| loading | Skeletons shaped like the summary card and four transcript rows. No spinner, no layout shift. |
| empty | Transcript imported but no attempted courses: says the transcript is empty and that grades appear once the import finds them. Not "No data". |
| error | Names what failed ("Could not load your profile"), shows the server's message, and offers retry only when retrying can help (`ApiError.retryable`). |
| disabled | Nothing is interactive, so nothing is disabled. Stated so it is a decision, not an omission. |
| validation | No input on this screen, so no validation. |
| mobile | Stacked rows as above. The one control (retry) is the shared `Button` at `sm`, as `CourseList`'s retry already is. |
| desktop | As the layout above. |

## Domain and explainability rules

- **Earned credits are computed by the backend**, in `app/domain/profile`, and rendered as
  returned. The frontend never sums credits — that is the same rule as timetable overlap
  (`react-frontend`: "If you find yourself comparing two time slots in TypeScript, stop").
- **A failed attempt is labelled in text**, not by colour alone: "Passed" / "Not passed" badges
  carry their own words (WCAG 1.4.1).
- **A course code the catalog does not know is shown, not hidden.** It is excluded from earned
  credits — BYTAN has no credit value for it and will not invent one — and the notice says exactly
  that. Silently dropping it would make the credit total unexplainable.

## Accessibility notes

- One `<h1>`; the transcript is an `<h2>` section. No skipped levels.
- Summary figures are a `<dl>`: the label is the term, the number is the description.
- The transcript is a `<ul>` of rows, so it reads as a list in a screen reader without relying on
  table semantics that the mobile layout drops anyway.
- The result count is announced once loading settles, via a visually hidden `role="status"`.
- No motion on this screen: nothing changes state after load, so there is nothing for motion to
  communicate.

## Privacy

The profile shows a pseudonymous handle's data. No name, no email, no SDU student number reaches
this screen — none of those exist in `StudentModel` (CLAUDE.md §11). The handle itself is not
displayed: it is an internal join key and would only invite someone to treat it as an ID.

Since BYTAN-54 a first and last name *are* stored — on `AccountModel`, beside the email, via the
settings screen (`docs/design/account-settings.md`) — and they still do not reach this screen: that
is now a decision rather than a fact about the schema, because the profile is the pseudonymous view
of the transcript and `StudentModel` stays free of identity.
