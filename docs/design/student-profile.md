# Student profile and transcript

Spec for BYTAN-18 (user story #7), updated for BYTAN-91's separate transcript pane. Product
surface — restrained and dense, not expressive (`.claude/skills/design-system/SKILL.md`).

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
3. **What you have taken** — in a separate Transcript pane, every attempted course with its grade
   and pass/fail outcome.
4. **What is missing** — completed codes that are not in this semester's catalog, so a gap is
   visible instead of silently dropped from the credit total.

## BYTAN-91 — separate transcript pane

The Profile pane remains a compact identity/progress summary. `?panel=transcript` opens the
read-only course history, so Profile does not initiate an additional transcript request. The
navigation order is Profile, Transcript, Account, Studies (and Admin for admins); on phones the
tab row may scroll horizontally. The dialog and its focus/URL behaviour stay unchanged.

For an SDU account, the pane calls BYTAN's `GET /api/v1/profile/transcript` only when mounted.
The backend uses the signed-in student's `data:read` token to call SDU Platform's
`GET /api/analytics/transcript`; it does not persist the response. Semester groups show the
course code and title, internal credits, ECTS, grade percentage, letter, grade point, and a
textual pass result. Missing values say “Unknown”. Semester and cumulative GPA and credit-unit
totals are explicitly labelled as *calculated by SDU Platform*, not verified official registrar
figures. BYTAN does not recompute them. The course-list result and semester grouping are owned by
the upstream response; no faculty, language, graduation date or other screenshot-only field is
invented.

For a non-SDU account the pane moves the existing BYTAN transcript list here and makes no live SDU
request. Opening directly by URL behaves the same as clicking its tab. Both versions provide a
layout-shaped loading state, an explained empty state, and a retry control only for retryable
errors; course rows stack without a horizontal table on mobile. The course count is announced in
a live region. All content is read-only, so there is no disabled or validation state.

The older layout description below documents the original combined BYTAN-18 pane; where it says
the course list is inside Profile, the BYTAN-91 split above supersedes it.

Earned credits lead because that is the number the credit-limit rule (story #12) and the
recommendation budget (story #17) both consume.

## Which surface

A **dialog over the current screen**, opened from the account menu's `Profile` item
(`docs/design/account-menu.md`) — not a route of its own. The menu's `Settings` item opens the same
dialog on its Settings tab (`docs/design/account-settings.md`).

It used to be a separate `/profile` workspace screen, and navigating there unmounted the assistant:
every answered question, picked section and message was gone on the way back. The dialog keeps the
screen underneath mounted. Its open pane lives in the URL (`?panel=profile|account|studies`,
added to whatever path and query are open; `settings` means Account). A reload reopens it, and
the browser's Back button closes it. `ProtectedRoute` mounts it over the assistant at `/` or the
catalog at `/courses`. Old `/profile` and `/settings` links redirect to `/?panel=…`; the Admin
pane is `?panel=admin`, shown to admins only. An old `?panel=password` no longer opens a pane.

It is a native `<dialog>` opened with `showModal()`: focus containment, Escape, the inert background
and focus return come from the platform.

BYTAN-84 restored `/courses`; the dialog stays mounted over either protected screen.

## Layout

A settings window, not a long form: one dialog, capped at 48rem (`max-w-3xl`) and at a **fixed height**
(`min(40rem, 100dvh − 2rem)`), so switching panes never resizes it under the pointer.

- **Side navigation** (14rem): a "Profile & settings" label above three tabs — **Profile**,
  **Account**, **Studies**. The account name belongs inside the Profile pane, not in navigation
  shared by all panes (see *Privacy*).
  On a phone it becomes a row of text tabs above the pane (all three fit 360px; narrower, the row
  scrolls sideways), and the label is dropped to give the pane the height.
- **One pane at a time**, scrolling on its own. The URL names it: `?panel=profile|account|studies`;
  `?panel=settings` (the account menu's `Settings` item, and older links) opens Account.

Profile pane:

- Account name when available, then program as `<dl>` entries (not headings — the transcript's
  `<h2>` is the pane's one heading), with the study year beneath them.
- One strip of three figures divided by hairlines — credits earned (in total), credit limit (per
  semester), courses passed (of all attempts) — not three cards.
- The transcript as a columned list: grade chip · course (title, then code and credits) · result.
  The grade sits in a fixed-width column so grades line up into a scannable strip. Result is a
  check or a cross with its word; on a phone the word is visually hidden on a pass only.
- The unknown-code notice is a quiet box (hairline, body text, tinted icon) directly above the
  transcript: it qualifies the list, so it belongs next to it, and a standing caveat in a filled
  colour block reads as an alarm.

Settings panes: **Account** holds name and email, and **Studies** holds program and year. SDU
accounts see read-only values from SDU Platform; e-mail accounts may edit their values. Theme and
Log out stay in the account menu.

Nothing on the Profile pane edits the student's record.

Earned credits and the credit limit are never shown as a ratio or a progress bar: the first is a
lifetime total and the second is per semester, so "28 / 21" would read as an overrun that is not
one.

## Mobile (≥ 360px)

The dialog keeps a 1rem gutter of backdrop on each side so it still reads as a layer. The
transcript is a list of stacked rows, never a horizontally scrolling table: title on the first line,
code/credits as a wrapped definition row beneath. The three figures stay side by side — each is a
number and a short unit, and their labels wrap rather than truncate at 360px.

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

- The dialog is named by `aria-label` ("Your profile and settings"); it adds no `<h1>`, because the
  screen underneath keeps its own. Inside a pane the headings start at `<h2>` (the transcript, or
  each settings section) with course rows at `<h3>`. No skipped levels.
- Focus: `showModal()` contains it; on close it returns to the account menu's trigger, because the
  menu item that opened the dialog has already unmounted and a dialog closed by unmounting skips the
  platform's own focus restore.
- Summary figures are a `<dl>`: the label is the term, the number is the description.
- The transcript is a `<ul>` of rows, so it reads as a list in a screen reader without relying on
  table semantics that the mobile layout drops anyway.
- The result count is announced once loading settles, via a visually hidden `role="status"`.
- Motion only says what changed: the dialog lands (`animate-land`) over a fading backdrop
  (`animate-veil`), and a pane arrives (`animate-option`) when the student switches to it. All
  within 300ms and removed under `prefers-reduced-motion`.
- Switching panes, or closing, discards an unsaved draft in a settings form — each pane mounts
  fresh. A deliberate simplification: the forms are short, each has its own Save, and a hidden
  mounted pane would keep validation and focus logic running out of sight. Revisit if students
  lose drafts in practice.
- History: the menu opens the dialog with a push, so Back closes it; closing by the control,
  Escape or the backdrop replaces the entry, which leaves one extra identical entry behind — Back
  from there stays on the same screen once. Accepted rather than tracking how the dialog was
  opened.

## Privacy

The student record and `GET /profile` remain pseudonymous: they contain no name, email or SDU
student number. The internal handle is not displayed. The authenticated Profile pane separately
reads the signed-in account's optional name from `/auth/me` and places it beside the transcript.
For SDU accounts that name is refreshed from SDU Platform on sign-in. This UI composition does not
copy identity into `StudentModel`, transcript responses, fixtures, or assistant prompts.
