# Account settings

Spec for the account settings screen. Product surface — restrained and dense, not expressive
(`.claude/skills/design-system/SKILL.md`).

This is what the `Settings` row of `docs/design/account-menu.md` opens. That row is disabled today
and reads `No settings to change yet`; it becomes a live `<Link>` to `/settings`, and the reason
line comes off it. Nothing else in that menu changes.

Four groups, decided by the team: **name**, **email**, **password**, **studies** (program and year
of study). This spec designs them; it does not reopen the scope.

> **BYTAN-86 update.** The **password** group was removed: `PUT /account/password` and the password
> section no longer exist, and every password passage below (§3, *Email and password: what happens
> to the session* for the password half, the password rows of the state and error tables, the
> password entries of the inventory) is historical. Email still needs the current password.
> Accounts that sign in with SDU Platform get a read-only variant — see *SDU Platform variant*
> above.

## SDU Platform variant (BYTAN-86)

For an account with `profile_editable === false` (`profile_source: "sdu_platform"`, from
`GET /auth/me`), name, e-mail and studies come from SDU Platform and there is no edit form:

- Each section keeps its heading and shows the values as read-only text with the note
  `From SDU Platform`. No inputs, no `Save`, no current-password field.
- Name is the whole SDU `fullname`, shown as one value; when SDU sent none it reads
  `Not provided by SDU Platform`.
- Studies come from `GET /account/studies` (`source: "sdu_platform"`, `editable: false`). A null
  `credit_limit` hides the credit-limit row; a null `program` reads `Not provided by SDU Platform`.
  The profile overview (`GET /profile`) carries the same `source` and `editable`.
- A write to name or studies for such an account is refused with **409 `sdu_profile_read_only`**;
  the UI never offers one, so the code only matters to other clients.
- E-mail accounts and fixture mode keep the editable forms described below.

> **The backend half is being built in parallel on this branch.** As of writing, uncommitted work
> already adds `accounts.first_name`/`last_name` (`String(80)`, nullable), the four request bodies in
> `backend/app/schemas/account.py`, `AccountRead.from_model` carrying the name, and
> `backend/app/core/email.py` as the single server-side SDU-domain rule. The service and the routes
> do not exist yet. Every number and error code below is quoted from that work rather than proposed
> against it; *Backend gaps* lists only what is still genuinely missing. Re-read those two files
> before implementing — they moved during this spec.

## Goal

Let the student correct the account facts BYTAN holds about them — what to call them, how they sign
in, and which program and year they are in — without wondering which of those facts a registration
verdict was built on.

## Primary action

**Save one section.** There is no single screen-wide save (see *The grouping decision*), so the
primary action is scoped: within each section, its own `Save` button is the one primary control.
Everything else on the screen — the back control, the reveal toggles, the link to the profile — is
secondary.

Stated that way because the alternative reading ("the primary action is *Save*, globally") is the
decision this spec rejects, and the reason it is rejected is in the next section.

## Information hierarchy

1. **Name** — the cheapest, safest change, and the only one that needs no credential. It is first so
   the student meets the screen's pattern (fields, then a section-level `Save`) on the change that
   cannot lock them out.
2. **Email** — how they sign in. Second because it is identity, and because it carries the first
   "this needs your current password" gate.
3. **Password** — the most consequential change on the screen, and the one that has to say what
   happens to the session.
4. **Studies** — program and year. Last, deliberately: it is the only group whose values are
   *evidence about the student's academic standing* rather than account preferences, it carries a
   disclosure the other three do not, and putting it above the credential sections would imply the
   student is expected to keep it current by hand.

Deliberately **not** on this screen: theme (it lives in the account menu, where it already works and
applies instantly — moving it here would make it a saved form field, which it is not), notification
preferences, language, connected SDU portal credentials, data export, account deletion, session
management ("sign out other devices"), avatar upload. None exists. A settings screen of dead
sections is the failure `docs/design/account-menu.md` already refuses for the menu itself.

Also not here: **the transcript**. Grades are evidence, not settings
(`docs/design/student-profile.md`, *Primary action*). The Studies section links to the profile
rather than duplicating any of it.

## Which surface

> **Updated by BYTAN-80 (2026-10-01):** the navbar shell (`AppLayout`) is retired and `/` is the assistant, so the "two navigation worlds" below no longer exist; the dialog opens at `/?panel=…`.

> **Update:** superseded — settings is now the **Settings tab of the profile dialog**, opened over the
> current screen from the account menu (`?panel=settings`), not a `/settings` route; `/settings`
> redirects to it. The dialog carries its own close control, so the back control below is gone. The
> four sections and every rule in them are unchanged (`frontend/src/features/account/AccountSettings.tsx`).
> See `docs/design/student-profile.md`, *Which surface*. The original reasoning is kept below.

A **workspace surface**, like `/profile` and `/assistant` — an island on the ambient background,
outside `AppLayout`'s navbar, reusing `frontend/src/styles/workspace.css`.

Justified rather than assumed:

- Settings is the profile's sibling. Both are "the account, examined" and both are reached from the
  same account menu. Rendering one as a floating island and the other under a navbar would make the
  menu's two destinations look like two different products.
- The account menu is mounted on **both** surfaces (navbar and assistant rail), so the screen it
  opens must work when arrived at from either. The workspace surface has no navbar to lose; the
  `AppLayout` shell would be the odd one out for a student who came from the assistant.
- It owns the whole viewport and carries its own way back, exactly as `ProfilePage` does.

**Back control.** A single back control in the island header, `ArrowLeft` in `.workspace-icon`,
labelled `Back to the registration assistant`, pointing at `ASSISTANT_PATH` — the same control
`ProfilePage.tsx` already renders. Not `history.back()`: a deep link, a reload after a save, or an
arrival from the navbar surface would leave it pointing nowhere or at `/login`.

**New route:** `/settings`, as `SETTINGS_PATH` in `frontend/src/routes/paths.ts`, registered beside
`profile` inside `ProtectedRoute` and *outside* the `AppLayout` child list — the same two lines
`profile` has in `frontend/src/routes/index.tsx`.

> The open question `docs/design/student-profile.md` raises — BYTAN has two navigation worlds and one
> will give — is unchanged by this screen. Settings joins the workspace world; if `AppLayout` is
> retired, nothing here moves.

## The grouping decision

**Four independent forms in one island, each with its own `Save`. No global save, no global
"unsaved changes" bar.**

This is the screen's main decision, so here is the whole argument:

1. **The credential requirement differs per group.** Email and password require the current
   password; name and studies do not. A single global save either demands the current password to
   rename yourself — which teaches the student that BYTAN asks for a password for no reason — or
   sends the password field along with edits that had no business carrying it.
2. **They are four different requests.** Each group is its own backend mutation (see *Backend gaps*).
   A global save would be four sequential calls with four independent failure modes, and a
   half-applied save is exactly the unexplainable state this product exists to avoid: "your name
   changed, your email didn't, and we cannot tell you why" is not something the UI can honestly
   render.
3. **A per-field server error has to land somewhere.** `email_already_registered` belongs under the
   email field; a wrong current password belongs under whichever section asked for it. With one
   global submit, both errors arrive attached to a form the student has mentally finished with.
4. **The password change may end the session.** Whatever the backend decides (see *Email and
   password: what happens to the session*), that outcome must not be entangled with a pending name
   edit that then silently does not apply.
5. **Studies carries a disclosure** the other three do not. A global save would make the student
   accept that caveat to change their surname.

Consequence, accepted: the student who edits three sections presses `Save` three times. That is
three explicit, individually-reversible acts instead of one opaque one, on a screen visited rarely
and never under the registration-window clock that the timetable screens are.

**Section `Save` is disabled until that section is dirty and valid**, with the reason in text beside
it — `Nothing changed yet` — never a bare greyed button and never a tooltip (design-system: disabled
states carry words). It is also disabled while its own request is in flight, where the reason is the
label: `Saving…`.

**Sections do not disable each other.** A save in flight in one section leaves the other three fully
editable; they are separate requests, and freezing the screen would imply an atomicity that does not
exist.

## Desktop layout

One island, centred, capped at **40rem** — narrower than the profile's 52rem. A form is a column of
single-line fields, and a text input stretched past ~40rem puts the caret so far from the label that
the pairing stops being obvious. The extra viewport width is used by *centring the column and
keeping the label–field–message triple tight*, not by growing it; there is nothing on this screen to
compare side by side, which is the one thing extra width is otherwise for.

Island structure, top to bottom:

- **Header** (`h-16`, matching `ProfilePage`): back control, `Settings` icon (hidden below `sm`),
  `<h1>Account settings</h1>`, and one supporting line — `Changes apply to BYTAN only · BYTAN never
  signs in to the SDU portal for you` — dropped below `sm` for the reason `ProfilePage` documents.
- **A scrolling body** holding the four sections in the hierarchy order above, separated by
  `--color-border` hairlines, not by four nested cards. A card around every section is the "card
  around every paragraph" the design system rejects, and on a glass island a nested opaque `Card` is
  the foreign object `workspace.css` already warns about.
- Each section is `<section aria-labelledby>` with an `<h2>`, a one-line description, its fields, and
  its footer row (`Save` + status).
- Fields are one per row at every width. **Exception:** first name and last name sit side by side at
  `sm` and up — they are two halves of one value and two short inputs, and stacking them adds a row
  of vertical travel for nothing.

## Mobile (≥ 360px)

- Single column throughout; the name pair stacks.
- Every input is the existing `Input`'s `h-11` (44px). The reveal toggle in `PasswordInput` is
  already a 44px `w-11` hit area. `Save` is the shared `Button` at its default size — not `size="sm"`,
  which is right for a retry inside an `Alert` and wrong for the one control on the screen that
  commits a change — full width within its section footer.
- The header's supporting line is dropped (see above).
- The island body scrolls; the header does not. Same `flex` column and `overflow-y-auto` split
  `ProfilePage.css` uses.
- **No sticky save bar.** With four per-section saves there is no single button to pin, and a sticky
  bar over a 640px-tall phone would cover the field the student is typing in.
- The Studies disclosure `Alert` keeps its full text at 360px. It is the one piece of prose on this
  screen that must not be truncated or hidden behind a disclosure toggle — a caveat the student has
  to tap to read is a caveat the team gets credit for without the student getting the warning.

## The four sections

### 1. Name

Two optional fields: `First name`, `Last name`. Both `Input`, `autoComplete="given-name"` /
`"family-name"`.

- Section description: `Optional. BYTAN uses this to address you — it is never sent to the SDU
  portal.`
- **Both empty is a valid, savable state.** A student who filled in a name may remove it, and the
  copy on the `Save` row after such a save says `Name removed`, not `Name saved`. Anything else makes
  the field a one-way door. The contract supports it directly: `AccountNameUpdate` requires both keys
  and both are nullable, so `null` unambiguously means "clear this". **The frontend sends `null`, not
  `""`** — the backend normalizes blank to `null` anyway, but sending the empty string would mean the
  UI is relying on a coercion rather than stating what it means.
- One field filled and the other empty is valid too. A student with a mononym is not a validation
  error.
- Validation: trim before compare and before submit; reject only length (`max 80 characters` each),
  matching `NAME_MAX_LENGTH` and `accounts.first_name`'s `String(80)` — no character-class rule. A
  name-shaped regex is a way to tell students with apostrophes, hyphens or non-Latin scripts that
  their name is invalid, and BYTAN has no use for the field that would justify it.
- `required` is **not** set on either field, and neither carries the `FormField` asterisk.

### 2. Email

- `New email` — `Input type="email"`, `autoComplete="email"`, prefilled with the current address from
  `useAuth()` → `account.email`, so the student sees what they are changing from. The `<h2>`'s
  description names it too: `You sign in with <current email>.`
- `Current password` — `PasswordInput`, `autoComplete="current-password"`. It appears *in this
  section*, not once at the top of the screen: a credential gate belongs next to the thing it gates,
  and a single shared password field at the top would read as a screen-wide unlock.
- Validation reuses the **exact rules already shipped** in `LoginForm`/`RegisterForm`: non-empty,
  `EMAIL_PATTERN`, and the `@sdu.edu.kz` domain requirement, with the same three strings. Those
  validators are currently duplicated in both auth forms; this screen is the third caller, which is
  the point at which they move to a shared module rather than being copied a third time.
- `Save` is disabled with `Nothing changed yet` while the field still equals the current address —
  including after a case-only edit, since the backend normalizes and matches case-insensitively
  (`backend/app/api/routes/auth.py`, `AccountModel.email`). The reason text for that case is
  explicit: `That is already your email address.`

### 3. Password (removed by BYTAN-86)

Three fields: `Current password`, `New password`, `Confirm new password` — all `PasswordInput`,
`autoComplete` `current-password` / `new-password` / `new-password`.

- **Minimum is 8 characters, maximum 128.** Exactly `RegisterRequest`'s `min_length=8`,
  `max_length=128` (`backend/app/schemas/auth.py`). Shown as the `New password` field's hint, in
  `RegisterForm`'s existing words: `At least 8 characters.` No complexity rule, no strength meter, no
  stricter policy — a rule the frontend enforces and the backend does not is a rule that disappears
  the moment anything else calls the API.
- **Yes to a confirmation field.** BYTAN has **no password-reset flow** — `backend/app/api/routes/auth.py`
  is `register`, `login`, `logout`, `me`, and nothing else — so a mistyped new password locks the
  student out of the account permanently. The reveal toggle mitigates that for a sighted student on a
  desktop, and not at all for a phone keyboard or a password manager filling the field. The
  confirmation field stays until a reset flow exists, and its justification is written here so it can
  be removed on purpose rather than by taste.
- Mismatch message, on blur of the confirm field and on submit: `The two passwords do not match.`
  tied to the confirm field only — the new-password field is not marked invalid, because it may well
  be the correct one.
- The reveal control is `PasswordInput`'s existing per-field toggle, unchanged: local state, never
  moves focus, never submits, and **not** shared across the three fields. One toggle revealing all
  three would show the current password because the student wanted to check the new one.
- On success, all three fields clear. A retained password field is a password sitting in the DOM for
  the rest of the session.

### 4. Studies

Two fields: `Program`, `Year of study`.

- `Program` — `Input type="text"`, trimmed, **2 to 120 characters**, matching
  `PROGRAM_MIN_LENGTH`/`PROGRAM_MAX_LENGTH` and `StudentModel.program`'s `String(120)`. Empty message:
  `Enter your degree programme.` Too-short message: `Enter your programme as you would recognise it on
  your profile.` — the backend's floor of 2 exists to reject a stray character, so the UI's message
  says what a good answer looks like rather than quoting a character count at the student.
  **Not a `<select>`:** there is no list of programs anywhere in the API, the model, or
  `fixtures/synthetic/students.json` (one value: `"Information Systems"`), and there is no `Select`
  primitive in `frontend/src/components/ui/`. Inventing a dropdown means inventing its options, and
  a program the student cannot find in a list they did not agree to is worse than a free-text field.
- `Year of study` — `Input type="number"`, `inputMode="numeric"`, `min={1}`, `max={6}`, validated as
  an integer in 1–6. The range is the contract's, not the UI's: `StudentStudiesUpdate.year` carries
  `ge=1`/`le=6` (`YEAR_MIN`/`YEAR_MAX`), so the frontend is restating a server rule rather than
  inventing one. Message: `Enter your year of study as a whole number between 1 and 6.`
- `credit_limit` comes back on `StudentStudiesRead` and is **not** editable here — it is academic
  policy, not a preference. It is not displayed on this screen either; `/profile` is where it is shown,
  next to the earned credits it is checked against.
- **No current-password gate.** These are not credentials and cannot be used to take the account.
- Section footer also carries a link: `See your profile and transcript` → `PROFILE_PATH`. That is
  where these two values are *displayed* and where the evidence they describe lives, so the link is
  contextual rather than decorative navigation.

#### The disclosure — the honest version

An `Alert tone="info"` directly above the two fields, inside the section, always visible:

> **BYTAN treats these as your own statement, not as verified records.**
> Saving this links BYTAN to your own study record. From then on your profile, eligibility checks and
> recommendations use your own transcript instead of the demo data — and until your transcript is
> imported, that transcript is empty. The programme and year you enter are shown as you typed them and
> are not checked against SDU.

Once a record is linked, "Saving this links…" is no longer true, so the body switches to: *BYTAN uses
your own study record: your profile, eligibility checks and recommendations use your own transcript
instead of the demo data — and until your transcript is imported, that transcript is empty. The
programme and year you enter are shown as you typed them and are not checked against SDU.*

*How the copy got here.* The first draft said BYTAN uses the programme "when it explains that a
course is mandatory for your programme" — false, no rule reads the value. The review draft then said
the save "does not change your eligibility checks, recommendations, grades or earned credits" —
false once the backend moved every student-reading endpoint onto one resolver
(`backend/app/services/students.py`, see *Backend gaps*): the first save links the account to its own
record, and from then on the profile, eligibility and recommendations are computed from that record's
transcript. That transcript is filled only by an operator-run import
(`python -m app.scripts.import_transcript`); until then it is empty, so earned credits read 0 and
every prerequisite reads as missing. The copy above says exactly that.

Note on the first line of that copy: it does **not** claim the values came from the transcript. With
the studies save now creating the student record, the very first value a student sees here may be one
they typed themselves, and an Alert that opens by telling them SDU provided it would be false on the
most common path.

Three things this copy does on purpose:

- **`tone="info"`, not `warning` or `danger`.** The team decided to allow the edit. A red panel over a
  permitted action is a scare notice, and a student who learns to dismiss one panel dismisses the
  next.
- **It names the real consequence, and not an invented one.** What changes on the first save is
  *whose transcript* every verdict is computed from — the demo student's, then the student's own,
  which is empty until imported. That is a large visible change (earned credits drop to 0,
  prerequisites read as missing), and a student who is not told will read it as BYTAN breaking.
  What does **not** change anything is the *values*: `check_eligibility` keys on the transcript, the
  catalog's prerequisites and `selected_credits` against `credit_limit` (a separate stored field this
  screen does not touch), and no engine branches on `program` or `year` — `program` appears once,
  inside a fixed recommendation reason string (`backend/app/domain/recommendations/scoring.py:142`),
  and `year` is read by nothing under `backend/app/domain/eligibility/`. So the copy says the values
  are shown as typed, and claims nothing about them feeding a rule.
- **It does not promise that stays true.** If a future story makes `year` or `program` an input to
  any verdict, or changes how a linked record's transcript is filled, **this Alert is a required edit
  in that story**. Written here so that obligation is discoverable.

The profile spec's rule — *a student never types their own academic evidence in* — is not repealed.
It still holds for grades and credits, which remain read-only on `/profile`. What is carved out is
the two descriptive fields, and the Alert is the carve-out's terms.

## Email and password: what happens to the session (password half removed by BYTAN-86)

The session is a signed JWT over `account.id` in an httpOnly cookie (`app.core.session`, per
`backend/app/api/routes/auth.py`'s module docstring). It references neither the email nor the
password hash, so **as the backend is built today, neither change invalidates it** — on either save
the student stays signed in, on this device and on any other.

That is what the UI says, because the UI describes what the backend does:

- Email section, as static text under the `Save` row: `You stay signed in. Next time you log in, use
  your new email address.`
- Password section, same position: `You stay signed in on this device. Any other device where you are
  signed in stays signed in too.`

Two honest consequences, flagged rather than hidden:

- The password copy says outright that other sessions continue. An earlier draft said only `You stay
  signed in on this device.`, which invites the reading that other devices were signed out. They are
  not: the session is a JWT with no revocation, valid for up to 14 days
  (`session_token_expire_minutes`, `backend/app/core/config.py`).
- **If the backend later rotates or clears the session on a password change** (a reasonable thing to
  want, and a separate backend issue), both lines change, and the password save gains a redirect to
  `LOGIN_PATH` with a `role="status"` announcement before it. That branch is specified but not built,
  and the UI must not pre-emptively claim it.

## The eight states

Per section, because the sections fail independently. "Section" below means any of the four.

| State | Behaviour |
|---|---|
| **default** | (Password section removed by BYTAN-86; three sections remain.) All four sections, expanded, editable. Name and email prefilled from `useAuth()`; program and year prefilled from the studies query. Password fields always start empty. Each `Save` disabled with `Nothing changed yet`. |
| **loading** | Only the Studies section can load: name and email come from the already-resolved session (`ProtectedRoute` + `staleTime: Infinity`, the same argument `docs/design/account-menu.md` makes for the menu having no loading state), and the password fields have nothing to fetch. Studies shows two `Skeleton`s shaped like its two inputs plus one for the `Save` row, so nothing shifts; a visually-hidden `role="status"` says `Loading your program and year`. The other three sections render normally — blanking a form that is ready because one section below it is fetching is a layout shift with no information in it. |
| **empty** | The one real empty case is Studies with **no linked study record yet**: `AccountModel.student_id` is nullable, and per its revised docstring the `students` row is created *by this screen's first studies save*. So empty is not a dead end — it is the pre-fill state. The two inputs render blank and editable, and the section's description changes to `BYTAN does not know your programme yet. Saving it here is what creates your study record.` The `Save` row's disabled reason changes from `Nothing changed yet` to nothing at all — with no stored values, any valid pair is a change. An `EmptyState` is **not** used: there is nothing to explain the absence of, because the form in front of the student is the thing that fills it. Name is never "empty" either — unset is its valid default. So no section on this screen renders `EmptyState`, and that is a decision, not an omission. |
| **error** | Two distinct shapes. **(a) Load error** (Studies only): an `Alert tone="danger"` in place of the fields — `Could not load your program and year`, the server's message, and a `Try again` button only when `ApiError.retryable` (the rule `TranscriptList` and `CourseList` already follow). **(b) Save error**, split below into whole-form and per-field. |
| **disabled** | `Save` is disabled in exactly three situations, each with its reason in text beside it: `Nothing changed yet` (not dirty), `Saving…` (in flight, as the label), and — Studies only, with no linked record — the section has no `Save` at all rather than a permanently dead one. No input is ever disabled except while its own section's request is in flight, where `aria-busy` on the `<form>` carries it. Nothing on this screen relies on opacity alone. |
| **validation** | On blur of each field and again on submit, matching `LoginForm` exactly: message beneath the field via `FormField`'s `error`, `aria-describedby` wired by the primitive, `aria-invalid` on the input, `novalidate` on the form. A field that is already showing an error re-validates on every keystroke so the message clears as soon as it is fixed — `handleEmailChange`'s existing idiom. A field that is clean does **not** validate while typing: telling a student their email is invalid on the second character is noise. |
| **mobile** | As *Mobile* above: single column, name pair stacks, 44px everywhere, full-width `Save`, no sticky bar, disclosure never truncated. |
| **desktop** | As *Desktop layout* above: one 40rem column, centred; the name pair goes side by side at `sm`. Extra width is spent on centring, not on stretching inputs away from their labels. |

### Success — what a saved section looks like

- The `Save` label returns from `Saving…`, the fields stay as saved (password fields clear), the
  section becomes not-dirty again and `Save` returns to `Nothing changed yet`.
- A confirmation line appears in the section footer beside `Save`: `Name saved` / `Name removed` /
  `Email saved` / `Password changed` / `Studies saved`, with a `CircleCheck` icon and
  `--color-success`. Icon **and** words, never the tick alone.
- **It is announced** by a per-section visually-hidden `role="status"` — the same idiom
  `ProfilePage.tsx` uses for its result count. The design system's live-region rule exists for
  exactly this: an async result arriving while focus is on the button that started it, where nothing
  is announced natively.
- The line persists until that section is edited again. It is not a toast (there is no toast
  primitive, and one is not worth introducing for this), and it does not auto-dismiss on a timer — a
  screen reader user who tabs back to check should still find it.
- On an email save, the session's cached `AccountRead` must be updated so the account menu header
  and this screen's prefill agree immediately. Stale identity in the menu after an email change is
  the one thing on this screen that would undermine the menu's whole purpose
  (`docs/design/account-menu.md`: confirming the session belongs to you).

### Save failure — per-field vs whole-form

The split is decided by whether the server named a field.

**Per-field** — rendered as that field's `FormField` error, no section-level `Alert`, focus moved to
that field:

| Server condition | Field | Copy |
|---|---|---|
| `email_already_registered` | `New email` | `That email is already registered to another account.` — and **no** "Log in instead" link. `RegisterForm` has one because the visitor has no session; here the student is already signed in, and offering to log in is offering to leave a form they have half filled. |
| non-SDU address (`app.core.email`'s `NOT_AN_SDU_EMAIL_MESSAGE`) | `New email` | The server's message, which is already word-for-word the string the two auth forms use — so the client validator and the server agree by construction. |
| `invalid_credentials` | `Current password` (email section only since BYTAN-86) | `That is not your current password.` |
| ~~backend rejects the new password's length~~ (removed by BYTAN-86) | | |
| backend rejects program or year | that field | The server's message, verbatim. |

**On attributing `invalid_credentials` to a field.** The backend returns login's generic code for a
wrong current password on purpose, and `app.core.email` explains why that genericness matters at
`/auth/login`: a distinct error there would let a client probe which emails exist. **That reasoning
does not transfer to this screen**, and the UI is right to name the field: the request is
authenticated, the account is already known, and `current_password` is the only credential in the
body — so there is nothing left to disclose, and a generic "something was wrong" on a form with one
password field in it would be withholding information from the student for no one's benefit. This is
the one place the frontend maps a deliberately generic code onto a specific field, so it is written
down rather than left as an accident.

**Whole-form** — anything the server did not attribute to a field (5xx, network failure, an
unrecognised error code): an `Alert tone="danger"` at the **top of that section**, titled per
section (`Could not save your name`, `Could not change your password`, …), body = the server's
message or `Something went wrong. Try again.`, and a `Try again` button only when
`ApiError.retryable`. Focus moves to the alert, which is `tabIndex={-1}` — `LoginForm`'s existing
`alertRef` pattern, and safe for the same reason it gives: focus was on the submit button, not
mid-field.

A failed save **never clears the fields**, including the password fields — a wrong current password
that also wipes the correct new password is a form that punishes the student for the server's answer.

## Domain and privacy rules

### The privacy reversal, stated as the new rule

`docs/design/student-profile.md` says plainly: no name, no email, no SDU student number reaches the
profile screen, because none is stored. Adding a name changes half of that, so here is the rule that
replaces it.

**New rule.** A first and last name are stored on `AccountModel` — the same table as the email, the
only table where a student's contact identity lives (`backend/app/models/account.py`'s own
docstring), and deliberately **not** on `StudentModel`, which stays pseudonymous.

| Where a name may appear | Where it may never appear |
|---|---|
| This screen's own fields | `StudentModel` or any of its tables |
| The account menu header, if the team later promotes it above the email (`docs/design/account-menu.md` flags the backend gap; this screen is what closes it) | `/profile` — it stays the pseudonymous view of the transcript, and the profile spec's Privacy section needs one sentence added saying so on purpose |
| A greeting the assistant renders **from the session**, if a later story asks for one | Any prompt, tool payload, context window or trace under `backend/app/ai/` — verified: nothing there reads account data today, and nothing should start (CLAUDE.md §11) |
| | Any log line, at any level |
| | `fixtures/synthetic/` — a fixture must stay runnable with no real identity in it |
| | Any URL, path segment or query parameter |
| | Any Jira issue, PR description, screenshot or deliverable under `weeks/` |

The email's rule is unchanged: it stays on the account, it reaches the account menu header and this
screen, and it reaches nothing else.

### Other domain rules this screen obeys

- **The frontend computes nothing.** It does not derive a credit limit from the year, does not
  re-check eligibility after a studies save, and does not predict what will change. It saves, and it
  re-reads what the server returns.
- **No invented explanation.** The disclosure describes behaviour verified in the domain code and
  cites it; it does not narrate a mechanism.
- **BYTAN never touches the SDU portal.** The header line says so, because a screen with an email and
  a password field is precisely where a student might assume otherwise (CLAUDE.md §6).

## Component mapping

### Reused as-is

| Element | Existing |
|---|---|
| Every label/field/message triple | `FormField` — `frontend/src/components/ui/FormField.tsx`, already owns `aria-describedby`, `aria-invalid`, the required asterisk and the hint/error swap |
| Text, email, number inputs | `Input` — `frontend/src/components/ui/Input.tsx` |
| All five password fields | `PasswordInput`, with its existing reveal toggle |
| Every `Save` | `Button` with `isLoading`, label changing to `Saving…` at the call site |
| Section-level save failure, Studies load failure | `Alert` (`tone="danger"`) |
| Studies disclosure | `Alert` (`tone="info"`) |
| No linked study record | *Not* `EmptyState` — the blank form is the empty state (see *The eight states → empty*) |
| Studies loading | `Skeleton` |
| Island, inner panels, 44px icon button | `.workspace-island`, `.workspace-panel`, `.workspace-icon` — `frontend/src/styles/workspace.css` |
| Header shape, ambient background, back control | the pattern in `frontend/src/pages/ProfilePage.tsx` |
| Icons | `lucide-react` — `ArrowLeft`, `Settings`, `CircleCheck`, plus `PasswordInput`'s own `Eye`/`EyeOff` |
| Identity source | `useAuth()` → `account.email` |
| Error shape and retry rule | `ApiError` / `ApiError.retryable` — `frontend/src/api/client.ts` |
| Class merging | `cn` — `frontend/src/lib/cn.ts` |
| Focus ring | the global `:focus-visible` rule in `index.css` |

### Deliberately not used

- **`Card`** around each section. Opaque, 8px radius, reads as a foreign object on a 26px glass
  island — the reason `workspace.css` already documents. Sections are separated by hairlines.
- **A `Select` primitive** for program or year. There is no options list in the API to populate one
  with, and no such primitive exists. If a programs enum or a year range ever lands in the contract,
  that story adds the primitive and this spec's two `Input`s become `Select`s — one new component,
  one issue, on real data.
- **A toast** for save confirmation. None exists; an in-section line that persists is both cheaper
  and better for a screen reader.
- **A strength meter** on the new password. It would score a policy the backend does not enforce.
- **A global unsaved-changes guard / route-leave prompt.** With four small independent forms it would
  fire on a field the student abandoned on purpose. The confirmation line makes saved-vs-unsaved
  legible without interrupting navigation.

### New

| New | Where | Why nothing existing fits |
|---|---|---|
| `AccountSettingsPage` | `frontend/src/pages/` | The screen. Owns the island, the header and the four sections' composition; owns no validation logic. |
| `NameSection`, `EmailSection`, ~~`PasswordSection`~~ (removed by BYTAN-86), `StudiesSection` | `frontend/src/features/account/` | One component per form, because they are four independent submits with four different credential and error shapes. A single `SettingsForm` component would reintroduce the global-save coupling this spec rejects, in code. A new `features/account/` folder rather than `features/auth/`: name and studies are not authentication, and `features/profile/` is the read-only transcript view. |
| `useUpdateName`, `useUpdateEmail`, ~~`useUpdatePassword`~~ (removed by BYTAN-86), `useUpdateStudies` | `frontend/src/features/account/` | One TanStack mutation per endpoint, each invalidating only what it changed (`ACCOUNT_QUERY_KEY` for name and email; `['profile']` for studies). |
| Shared email/password validators | `frontend/src/lib/` (or `features/auth/`) | `validateEmail` and the 8-character password rule are currently **copied** in `LoginForm.tsx` and `RegisterForm.tsx`. This screen is the third caller, which is where they move instead of being copied again. Moving them is in scope for this story; changing their behaviour is not. |
| `SETTINGS_PATH` | `frontend/src/routes/paths.ts` | Both the account menu item and the route need the same name, and neither should hardcode it. |
| `.settings-workspace` / `.settings-island` | `frontend/src/pages/AccountSettingsPage.css` | The 40rem cap and the flex column, mirroring `ProfilePage.css`'s two rules. Geometry stays with the page; the glass stays in `workspace.css`. |

**`AccountMenu.tsx` changes by two lines:** the `Settings` item gains `to={SETTINGS_PATH}` and loses
`disabled` and `reason` (`frontend/src/components/AccountMenu.tsx:126`). `MenuItem` already renders a
`<Link>` when given `to`, so no primitive changes. Its test's "disabled with a reason" assertion for
that row becomes a navigation assertion.

### The forms-library conflict — resolve before implementing

`.claude/skills/react-frontend/SKILL.md` §Forms says **React Hook Form + a Zod schema derived from
the generated types**. Neither library is installed (`frontend/package.json`), and both existing
forms deliberately did not add them — `RegisterForm.tsx`'s own doc comment says adding a form library
for one two-field form was a bigger call than that issue, and `LoginForm.tsx` repeats it.

This spec's position: **what is binding is the skill's behavioural contract** — validate on blur and
on submit, message next to the field, tied with `aria-describedby`, submit disabled only while the
request is in flight and never as a substitute for showing what is wrong. Every rule above satisfies
it. Whether that contract is met by React Hook Form + Zod or by the shipped `useState` + pure
validator idiom is an implementation call, and this spec recommends the shipped idiom: four forms of
two or three fields each, no dynamic arrays, no cross-field logic beyond one password comparison,
against a ~30kB dependency and a second validation vocabulary living beside the one already in
`LoginForm`.

**This is a team decision, not a designer's.** Flagged rather than silently resolved either way, and
the reviewer should land it before the branch opens. If the answer is to adopt React Hook Form + Zod,
nothing in the eight states, the copy or the accessibility floor changes — only where the validators
live, and the migration of the two auth forms becomes its own issue rather than a drive-by.

## Accessibility notes

- **Headings.** One `<h1>` (`Account settings`) in the island header; one `<h2>` per section, no
  skipped levels. Each section is `<section aria-labelledby="…">` so it is reachable as a landmark
  region and announced by its own name.
- **Four `<form>` elements**, one per section, each with its own `onSubmit` and `noValidate` —
  so `Enter` in any field submits that section and only that section. Nesting all four fields under
  one `<form>` would make `Enter` in the name field fire whatever submit came first.
- **Label association** is `FormField`'s job and is never bypassed: every input gets its `id` from the
  render prop, and no placeholder stands in for a label. The name pair has two real labels, not one
  label over two inputs.
- **Focus order** is DOM order: back control → name fields → name save → email fields → email save →
  password fields → password save → studies fields → studies save → profile link. The `PasswordInput`
  reveal toggle sits after its input, which is where it visually is.
- **Focus after a failed submit.** First invalid field for a validation failure, in field order —
  `LoginForm`'s `submit()` idiom exactly. For a per-field *server* error, the named field. For a
  whole-form failure, the section's `Alert`, which takes `tabIndex={-1}`. Focus never jumps out of the
  section the student was working in.
- **Error announcement.** `FormField` already renders its error with `aria-live="polite"`, and `Alert`
  with `tone="danger"` is `role="alert"`. Between them every failure is announced without the screen
  adding a fifth live region.
- **Success announcement** is the per-section visually-hidden `role="status"` described above. This is
  the async result the design system's live-region rule is about: it arrives while focus is on the
  `Save` button, and nothing about it is announced natively.
- **In-flight state** is `aria-busy` on the section's `<form>` plus `Button`'s own `aria-busy` and the
  `Saving…` label. The spinner is `aria-hidden`; the words do the work.
- **Colour alone carries nothing.** An invalid field has a danger border *and* an icon *and* a message
  (`FormField`'s `CircleAlert`). A saved section has a `CircleCheck` *and* the word "saved". A disabled
  `Save` has its reason in text beside it. Remove every colour from this screen and all eight states
  are still legible.
- **Contrast.** The inputs are `--color-surface` on a `.workspace-island` that is
  `color-mix(--color-surface 65%, transparent)` over the ambient wash, which is not the flat
  `--color-bg` the tokens were checked against. `--color-fg-muted` hints, `--color-danger` messages and
  `--color-success` confirmations must each be re-measured **on the island, in both themes**, not
  assumed from `docs/design-system.md`. If a hint fails, it moves up to `--color-fg`; a form's hint
  text is not decorative.
- **Touch targets** ≥ 44px on every input, every toggle, every button, at every width.
- **Motion.** None. Nothing on this screen changes state except in response to a submit, and that is
  communicated by a label change and a message, not by movement. No entrance animation on the island —
  the profile has none either, and a settings screen that has to finish animating before it can be
  typed into is motion that delays interaction.
- **Autofill.** Correct `autoComplete` on all seven fields, so a password manager fills and — more
  importantly — *saves* the new password. Getting `new-password` wrong on this screen is how a manager
  keeps the old one and the student is locked out at the next login.

## Backend gaps — each a separate issue, none faked in the UI

Nothing in this section may be worked around by the frontend. Per CLAUDE.md §4, a contract change
starts in `backend/app/schemas/` and `backend/app/api/routes/` and regenerates
`frontend/src/api/generated/`.

**Closed on this branch** (BYTAN-54, uncommitted as of the last edit here — verify before relying
on it):

- The name columns and their 80-character cap; all four request bodies, with the 8/128 password
  policy, the 2/120 programme bounds and the 1–6 year range; `AccountRead` carrying the name; the
  single SDU-domain rule in `app.core.email`.
- **The routes and the service.** `backend/app/api/routes/account.py` serves `PUT /account/name`,
  `/email`, `/password`, `/studies` and **`GET /account/studies`**, which returns the account's own
  `StudentStudiesRead`, or `null` when nothing is saved yet — never the fixture's demo student. That
  `null` is what makes the Studies *empty* state detectable; the section reads this, not
  `GET /profile`. The client is regenerated and the screen is built on it.
- The studies save *creates* the `students` row and populates `AccountModel.student_id`.
- **`GET /profile` reads the session.** Omitted `student_id`, it reads the account's linked student
  (the fixture default only when there is none); an explicit handle for a *stored* student is honoured
  only for that student's own account and is otherwise a 404, like an unknown handle. The
  access-control question this section used to raise is closed as owner-only.
- `docs/design/student-profile.md`'s Privacy section has its sentence.

**Resolved while implementing** (recorded so the spec and the screen agree):

- *Studies with nothing saved.* The states table says the reason `Nothing changed yet` comes off,
  and the disabled row says the section has "no `Save` at all rather than a permanently dead one".
  Read together: `Save` is always rendered, never permanently disabled; with nothing saved it is
  disabled only until both fields hold something, with the reason in text — `Fill in both fields to
  create your study record.` — because no disabled control on this screen is ever bare. Once both
  are filled it is enabled, and an invalid value is reported on press, as everywhere else.
  `EmptyState` is not used (the *Component mapping* row naming it is superseded by the states table).
- *Server validation that is not the BYTAN envelope.* A Pydantic constraint on a request body
  answers with FastAPI's own 422 (`{detail: [{loc, msg}]}`). `ApiError` normalizes it to
  `validation_error` keyed by the last `loc` segment, so it lands on its field verbatim like any other
  per-field error. The client rules are kept no looser than the server's (email shape as `EmailStr`
  accepts it; lengths counted in code points, as Python counts them), so this is a backstop.
- *A save rejected as `not_authenticated`* ends the session client-side and the route guard sends
  the student to `/login?next=/settings`, rather than showing the error in the section.
- *Session change and the cache.* Login and logout drop every cached query except the session
  itself, and the four sections are keyed by account id, so a second student on the same machine is
  never shown — or able to save — the first student's cached values.

Still open:

1. **Whether a password change rotates or clears the session cookie.** The one product decision left.
   The UI copy above is written for "it does not" — `app.core.session`'s token carries `account.id`
   alone, nothing revokes it, and it is valid for up to 14 days. If the answer flips, two lines of
   copy change and the password save gains a `LOGIN_PATH` redirect (specified in *Email and
   password*, not built).
2. **No password-reset flow at all.** `backend/app/api/routes/auth.py` is `register`, `login`,
   `logout`, `me`. Out of this screen's scope, and the reason the confirmation field exists — worth its
   own story precisely so that field can later be removed on purpose.

**Closed on this branch after review** (BYTAN-54):

- **The Studies disclosure matches the resolver change.** It now says the first save links the
  student's own record, that profile, eligibility and recommendations then use its transcript, and
  that the transcript is empty until imported (*The disclosure*).
- **One student per session, on every endpoint.** `/profile`, `GET /eligibility/{code}`,
  `POST /eligibility/check`, `GET /eligibility/{code}/unlocks` and `GET /recommendations` all resolve
  the student through one rule (`backend/app/services/students.py`, `StudentResolver`): an explicit
  fixture handle → the caller's *own* stored handle (owner-only; anyone else gets the unknown-handle
  404) → the session's linked student → the fixture default. The timetable endpoints read no student.
  The AI tool registry is not wired to any HTTP route, so it has no session to resolve; its tools go
  through the same resolver with no account and therefore answer from the fixture (or a
  model-supplied fixture handle), and can never reach a stored record. Wiring the assistant to the
  session is the assistant route's story.
- **A linked student can be given a transcript.** `python -m app.scripts.import_transcript
  --directory <export> --account <email>` writes the export's completed courses (and the portal's
  credit limit) under the account's linked handle, creating and linking the record first if the
  account has none. The email is only a lookup key; it is printed nowhere. Before this, the
  account-derived handle and the export's SDU-derived handle never matched, so a saved study record
  could never receive a transcript.

## Open questions for the team

1. **React Hook Form + Zod, or the shipped idiom?** *Answered:* the shipped idiom (`useState` + pure
   validators), with the skill's behavioural contract kept. The shared credential rules moved to
   `frontend/src/lib/validation.ts`.
2. **Does a password change end other sessions?** *Still open* — item 1 of *Still open* above. It
   decides one line of copy and whether the password save redirects to `/login`.
3. **Does the name reach the account menu header?** This screen creates the field
   `docs/design/account-menu.md` said it would not fake. Promoting the name above the email there is a
   one-line change to that spec's header table, and it is that spec's call, not this one's.
4. **Is the studies save allowed to create the student record?** The backend on this branch does —
   the first save writes the `students` row and links it. That is a bigger act than "editing a setting",
   and it is what makes the section's *empty* state a form rather than a dead end. The Alert's wording
   above holds either way, but the team should confirm it deliberately rather than inherit it from an
   implementation detail.
