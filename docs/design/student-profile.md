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

A **dialog over the current screen**, opened from the account menu's `Profile` item
(`docs/design/account-menu.md`) — not a route of its own. The menu's `Settings` item opens the same
dialog on its Settings tab (`docs/design/account-settings.md`).

It used to be a separate `/profile` workspace screen, and navigating there unmounted the assistant:
every answered question, picked section and message was gone on the way back. The dialog keeps the
screen underneath mounted. Its open tab lives in the URL (`?panel=profile|settings`, on whatever path
is open), so a reload reopens it and the browser's Back button closes it; `ProtectedRoute` mounts it,
so it opens over `/courses` from the navbar menu as well. Old `/profile` and `/settings` links
redirect to `/assistant?panel=…`.

It is a native `<dialog>` opened with `showModal()`: focus containment, Escape, the inert background
and focus return come from the platform.

Open question for the team: `/courses` still lives under `AppLayout` and has no link to the
assistant. The app has two navigation worlds and one of them will have to give — that is an
information-architecture decision, not this story's to make.

## Layout

A settings window, not a long form: one dialog, capped at 48rem (`max-w-3xl`) and at a **fixed height**
(`min(40rem, 100dvh − 2rem)`), so switching panes never resizes it under the pointer.

- **Side navigation** (14rem): who is signed in (name, else "Your account", and the email) above four
  tabs — **Profile**, **Account**, **Password**, **Studies**. On a phone it becomes a row of text tabs
  above the pane, and the identity block is dropped to give the pane the height.
- **One pane at a time**, scrolling on its own. The URL names it: `?panel=profile|account|password|studies`;
  `?panel=settings` (the account menu's `Settings` item, and older links) opens Account.

Profile pane:

- Program as the heading, with "Year N · from your SDU transcript" under it.
- One strip of three figures divided by hairlines — credits earned (in total), credit limit (per
  semester), courses passed (of all attempts) — not three cards.
- The transcript as a columned list: grade chip · course (title, then code and credits) · result.
  The grade sits in a fixed-width column so grades line up into a scannable strip. Result is a
  check or a cross with its word; on a phone the word is visually hidden on a pass only.
- The unknown-code notice is a quiet box (hairline, body text, tinted icon) directly above the
  transcript: it qualifies the list, so it belongs next to it, and a standing caveat in a filled
  colour block reads as an alarm.

Settings panes: **Account** holds name and email, **Password** and **Studies** one form each —
exactly the forms `docs/design/account-settings.md` specifies. Each form ends in one footer row:
the reason Save is off (or the confirmation) on the left, Save on the right. Theme and Log out stay
in the account menu.

Nothing on the Profile pane edits the student's record.

Earned credits and the credit limit are never shown as a ratio or a progress bar: the first is a
lifetime total and the second is per semester, so "28 / 21" would read as an overrun that is not
one.

## Mobile (≥ 360px)

The dialog keeps a 1rem gutter of backdrop on each side so it still reads as a layer. The
transcript is a list of stacked rows, never a horizontally scrolling table: title on the first line,
code/grade/credits as a wrapped definition row beneath. The two credit figures stay side by side —
each is a number and a short note, which fits at 360px.

## The eight states

| State | Behaviour |
|---|---|
| default | Summary figures and the full transcript list. |
| navigation | In from the account menu's `Profile`/`Settings` items, or `?panel=` in the URL; out by the close control, Escape, a backdrop click or Back. |
| loading | Skeletons shaped like the summary card and four transcript rows. No spinner, no layout shift. |
| empty | Transcript imported but no attempted courses: says the transcript is empty and that grades appear once the import finds them. Not "No data". |
| error | Names what failed ("Could not load your profile"), shows the server's message, and offers retry only when retrying can help (`ApiError.retryable`). |
| disabled | Nothing on the Profile tab is interactive, so nothing is disabled. |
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
Settings tab (`docs/design/account-settings.md`) — and they still do not reach the Profile tab: that
is now a decision rather than a fact about the schema, because the profile is the pseudonymous view
of the transcript and `StudentModel` stays free of identity.
