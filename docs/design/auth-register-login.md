# Auth flow — Register and Login

> **Updated by BYTAN-85 (2026-10-01):** the SDU portal sign-in (student number, SDU password, 2FA) is removed; SDU sign-in goes only through SDU Platform OAuth. Portal sign-in text below is historical.
>
> **Updated by BYTAN-80 (2026-10-01):** `/` is the registration assistant; `/courses` and the navbar shell (`AppLayout`) are retired; the admin screen is a panel in the account dialog. Routing and `AppLayout` text below is historical.

Jira: BYTAN-12 (Register page), BYTAN-13 (Login page). Design-system source: `docs/design-system.md`
(working-tree version) and `.claude/skills/design-system/SKILL.md`.

Status: superseded in part by BYTAN-76 (2026-09-30): self-registration is removed and `/login`
is the SDU portal sign-in, with e-mail sign-in as a secondary demo door. The Register sections
below are historical.

Original status: implementation-ready spec. No application code included — this document is the contract for
the frontend engineer.

## 0. Scope and shared decisions

This spec covers two pages (`/register`, `/login`), the logged-out/logged-in states of the app
shell (`frontend/src/components/AppLayout.tsx`), the logout affordance, and the unauthenticated
visitor experience on a protected route. It intentionally does not cover the public marketing
landing page (separate, purple SaaS direction in `docs/design-system.md` §"Public landing
direction") — register and login are functional application screens reached *from* that landing
page or from a protected-route redirect, so they use the **standard app token set** defined in
`frontend/src/index.css` (`--color-bg`, `--color-surface`, `--color-primary`, etc.), light/dark via
`prefers-color-scheme`, the same as `CoursesPage`. They do not use the landing page's purple/dark
palette.

Decisions made below were not settled by the Jira stories. Each is called out inline with
`DECISION:` and repeated in the final report to the caller.

- **DECISION — no "confirm password" field.** Neither story's acceptance criteria nor QA scenarios
  mention a second password field. Adding one is a common pattern but is not required to satisfy
  BYTAN-12, and a typo'd password is already recoverable (the account simply won't log in, and
  password reset is explicitly out of scope for this iteration anyway — see §7). Kept to one
  password field on Register.
- **DECISION — client-side password rule is minimum length only (8 characters).** BYTAN-12 says
  "valid password" without defining validity. No backend password-policy field exists yet
  (`backend/app/schemas/` has no auth schema — see §8). Spec applies only a length floor client-side;
  if the backend later enforces more (e.g. must contain a digit), the **server error message is
  what the client renders** — the client must not invent additional client-side rules the backend
  didn't ask for, same discipline as "never render an explanation the frontend invented" in the
  design-system rules for recommendations.
- **DECISION — redirect targets.** BYTAN-12 QA scenario 1 says register → login page explicitly, so
  register never auto-logs-in. BYTAN-13 QA scenario 1 says login → "home page." The app's
  default authenticated route is `/`, the registration assistant (`DEFAULT_AUTHENTICATED_PATH`).
  This spec defines the login target as **the app's default authenticated route**, so it moves
  automatically if that changes — it is not hardcoded.
- **DECISION — redirect-back from a protected route.** Not mentioned in either story. Specified in
  §6 because a visitor who follows a deep link while logged out and is dropped on an unrelated page
  after login is a bad experience for a deadline-pressure tool. Uses a `next` query parameter.
- **DECISION — desktop layout stays a single centered column, no side panel.** The temptation on a
  wide viewport is to add a reassurance/marketing panel next to the form. The design system rejects
  "marketing hero sections inside application flows" and these are application flows, not the
  landing page. Desktop gets generous whitespace, not a second column.

## 1. New / modified UI primitives required

Read first: `frontend/src/components/ui/` has `Alert`, `Badge`, `Button`, `Card`, `EmptyState`,
`Skeleton`. None of them is a form input. Both screens need the same four building blocks, so they
are specified once here and referenced by name in the screen sections.

### 1.1 `Input` — new — `frontend/src/components/ui/Input.tsx`

Why new: no input primitive exists. `CoursesPage.tsx` hand-rolls a `<input>` with Tailwind classes
inline; that is the only precedent, and two more hand-rolled inputs would be the "second Button
component" problem the design system calls out.

- Renders a native `<input>`, forwards all `InputHTMLAttributes`.
- Props: `invalid?: boolean` (adds `aria-invalid` styling — red border, does not itself render the
  error text), everything else is standard HTML input props (`type`, `id`, `name`, `value`,
  `onChange`, `autoComplete`, `required`, `placeholder`, `aria-describedby`, `aria-invalid`, …).
- Height `h-11` (44px, matches `Button`'s `md` size) — same touch-target reasoning as `Button`.
- Classes: `rounded-[var(--radius-sm)] border border-[var(--color-border-strong)]
  bg-[var(--color-surface)] px-3 text-base text-[var(--color-fg)]
  placeholder:text-[var(--color-fg-subtle)]`, focus uses the global `:focus-visible` ring (already
  in `index.css`, do not override).
- `invalid` state: `border-[var(--color-danger)]` and nothing else — the colour is reinforcement,
  the actual error information is the adjacent text rendered by `FormField` (§1.3), never colour
  alone.
- Disabled: standard `disabled` attribute, `disabled:cursor-not-allowed disabled:opacity-50`
  (matches `Button`'s disabled treatment for visual consistency).

### 1.2 `Label` — new — `frontend/src/components/ui/Label.tsx`

- Renders a native `<label htmlFor={htmlFor}>`.
- Props: `htmlFor: string`, `children: ReactNode`, `className?: string`.
- Classes: `text-sm font-medium text-[var(--color-fg)]`.
- No visual variant needed. Kept as its own primitive (rather than inlined into `FormField`) because
  `CoursesPage`'s search field already needs a label (currently an inline `sr-only` label) and any
  future filter/search field benefits from the same primitive.

### 1.3 `FormField` — new — `frontend/src/components/ui/FormField.tsx`

The composite that wires label, input, hint and error together so no screen has to hand-assemble
`aria-describedby` again.

- Props:
  ```
  id: string
  label: string
  hint?: string        // helper text shown when there is no error, e.g. "At least 8 characters."
  error?: string        // validation or server error text; presence flips the field to invalid
  required?: boolean
  children: (inputProps: { id, 'aria-describedby'?, 'aria-invalid'?, required? }) => ReactNode
  ```
  (Render-prop or explicit `React.cloneElement` onto a single child `Input`/`PasswordInput` — either
  implementation is fine, the contract is that `FormField` computes and injects `aria-describedby`
  and `aria-invalid` rather than the page doing it by hand.)
- Layout: `Label` above, input in the middle, then **one** of hint or error below (error replaces
  hint, they are never shown stacked).
- Hint text: `text-sm text-[var(--color-fg-muted)]`, `id="{id}-hint"`.
- Error text: `text-sm text-[var(--color-danger)]`, `id="{id}-error"`, preceded by a small inline
  icon (`CircleAlert` from `lucide-react`, `aria-hidden="true"`, matches the icon already used in
  `ReasonList.tsx` for blocking reasons) — icon + colour + text, never colour alone, same rule the
  design system applies to conflicts.
- `aria-describedby` on the input points to `{id}-error` when there is an error, else `{id}-hint`
  when there is a hint, else omitted.
- `aria-invalid="true"` on the input when `error` is set.
- `required` renders a visually-subtle asterisk after the label text with `aria-hidden="true"` on
  the asterisk glyph itself (the semantic `required` lives on the `<input>` via the injected prop,
  not on the glyph).

### 1.4 `PasswordInput` — new — `frontend/src/components/ui/PasswordInput.tsx`

Why not just `Input type="password"`: the visibility toggle is a distinct, reusable behaviour
(icon swap, button semantics, its own `aria-label`) needed identically on both screens.

- Wraps `Input` with a trailing icon button inside the field's padding.
- Props: same as `Input` minus `type` (always starts `"password"`, internally toggled).
- Toggle button: `<button type="button">`, icon `Eye` (currently masked → click reveals) /
  `EyeOff` (currently revealed → click masks) from `lucide-react`, `aria-hidden="true"` on the icon.
- Button `aria-label`: `"Show password"` when masked, `"Hide password"` when revealed — this is the
  only accessible name, there is no visible text label on the toggle.
- Button hit area ≥ 44×44px even though the icon itself is small (`size-4`) — pad the button, don't
  shrink the target.
- Toggling does not move focus and does not submit the form. Toggle state is local, per-field,
  reset on unmount (not persisted).
- Uses the same `border-[var(--color-border-strong)]` / invalid styling as `Input` — it composes
  `Input` visually, it is not a separate visual language.

### 1.5 `Button` — existing, small addition — `frontend/src/components/ui/Button.tsx`

Not a new component. Both screens need a submitting state; add:

- New optional prop `isLoading?: boolean`. When true: the button is `disabled`, gets
  `aria-busy="true"`, and shows a small spinning `Loader2` icon (`lucide-react`, `animate-spin`,
  `aria-hidden="true"`) before the label text. `animate-spin` is already covered by the global
  `prefers-reduced-motion` rule in `index.css` (it zeroes all animation durations), so no extra work
  is needed to respect reduced motion.
- The *label text itself* changes at the call site (`"Create account"` → `"Creating account…"`,
  `"Log in"` → `"Logging in…"`) — that satisfies the design system's "disabled must say why, in
  text" requirement without `Button` needing to know page-specific copy.

### 1.6 `AuthLayout` — new shared composite — `frontend/src/components/AuthLayout.tsx`

Why new: Register and Login share an identical shell (centered single column, brand mark, `Card`
containing the form, a footer line with a link to the other auth screen). Without this, the shell
gets copy-pasted between two pages and drifts. Feature-agnostic (no data fetching), so it belongs in
`src/components/`, not `src/features/`.

- Props: `title: string`, `subtitle: string`, `children: ReactNode` (the form), `footer: ReactNode`
  (the "Already have an account? Log in" / "New to BYTAN? Create an account" line).
- Structure: brand mark (`GraduationCap` icon + "BYTAN" text, same treatment as
  `AppLayout`'s header brand, links to the public landing page `/`) above a `Card` (existing
  primitive, `max-w-sm` ≈ 384px, centered horizontally with `mx-auto`, vertical centring via
  `min-h-dvh` flex container on the page). `h1` = `title` (`text-2xl font-semibold`, the page's one
  `<h1>`), `subtitle` below it (`text-[var(--color-fg-muted)]`), then `children`, then `footer`
  below the card.
- Does not import `AppLayout` — auth pages are not inside the authenticated nav chrome. They get
  their own minimal shell (brand mark only, no nav, no user menu).

### 1.7 `UserMenu` — new shared composite — `frontend/src/components/UserMenu.tsx`

For the authenticated state of `AppLayout`'s header (§6). Kept deliberately minimal — no dropdown —
because nothing beyond logout exists to put in a menu yet; a dropdown would be scope invented ahead
of need.

- Props: `email: string`, `onLogout: () => void`, `isLoggingOut?: boolean`.
- Renders: truncated email (`max-w-[12rem] truncate text-sm text-[var(--color-fg-muted)]`,
  `title={email}` for the full value on hover) next to a `Button variant="ghost" size="sm"` labelled
  `"Log out"` (`isLoading={isLoggingOut}` → `"Logging out…"`).

## 2. Register page (BYTAN-12)

### User goal
"I want to create my own BYTAN account so I can start using the assistant."

### Entry points
- Landing page primary CTA ("Get started" / "Create an account").
- Login page footer link: "New to BYTAN? Create an account."
- Direct navigation to `/register`.

### Exit points
- Success → `/login` (never auto-login — QA scenario 1 is explicit about this).
- "Already have an account? Log in" footer link → `/login`.
- Brand mark → public landing page `/`.

### Primary action
**"Create account"** button. Everything else (the footer link) is secondary and visually
de-emphasised (plain text link, not a `Button`).

### Information hierarchy
1. Page title — "Create your BYTAN account" (the one `<h1>`).
2. The two fields, in order: Email, Password.
3. The primary button.
4. Footer link to Login — read last, visually smallest.

Not on this screen: SDU credentials, terms-of-service checkbox, password confirmation, any course
or schedule content. A registration form is not the place to start selling the product.

### Layout — mobile (≥360px)
Single column, full width minus 16px side gutters. `AuthLayout`'s `Card` has no fixed max-width
below `sm` breakpoint — it fills the viewport width with the 16px gutter coming from the page
container, not the card. Brand mark, then title/subtitle, then card, then footer link, all stacked,
all left-aligned (never centred paragraphs, per design system). Inputs and button are full width,
44px tall.

### Layout — tablet / desktop
`Card` caps at `max-w-sm` (384px), horizontally centred, vertically centred in the viewport when the
viewport is tall enough (`min-h-dvh` flex `items-center justify-center`), with a floor of the same
16px padding so it never touches the viewport edge. No second column, no side illustration (§0
decision).

### Fields

| Field | Type | Label | Placeholder | Autocomplete | Required |
|---|---|---|---|---|---|
| Email | `<input type="email">` via `Input` | `"Email"` | none (deliberate — see below) | `email` | yes |
| Password | `PasswordInput` | `"Password"` | none | `new-password` | yes |

Email placeholder is deliberately absent: a placeholder that looks like a real address risks being
misread as a pre-filled value, and the label already says what's needed. Password gets a **hint**,
not a placeholder, rendered by `FormField`: `"At least 8 characters."`

### Validation — client-side (on blur, re-validated on change after first error, and on submit)

| Field | Rule | Error copy (exact) |
|---|---|---|
| Email | empty | `"Enter your email."` |
| Email | not a valid email shape | `"Enter a valid email address."` |
| Email | does not use the `@sdu.edu.kz` domain | `"Use an @sdu.edu.kz email address."` |
| Password | empty | `"Enter a password."` |
| Password | fewer than 8 characters | `"Password must be at least 8 characters."` |

On submit, if any field fails validation: focus moves to the first invalid field, its `FormField`
error renders, nothing is sent to the server.

### Validation / errors — server-side

| Case | HTTP shape (expected) | Where it renders | Copy (exact) |
|---|---|---|---|
| Email already registered | 409 Conflict | `FormField` error under the **Email** field (this is field-specific information, unlike login — see §3) | `"This email is already registered."` followed by an inline link, same line: `"Log in instead"` → `/login` (prefilling nothing; the student re-types, this is a navigation link not a form action) |
| Any other 4xx/5xx or network failure | — | `Alert` (`tone="danger"`) above the fields, `role="alert"` | Title: `"Could not create your account"`. Body: the `ApiError.message` if the error is an `ApiError` (same pattern as `CourseList.tsx`), else `"Something went wrong. Try again."`. `Alert`'s `action` slot gets a `Button variant="secondary" size="sm"` labelled `"Try again"` only when the error is retryable (`ApiError.retryable`, same field `CourseList.tsx` already reads) |

### All eight states

| State | What is shown |
|---|---|
| **Default** | Empty Email and Password fields, button enabled, no errors, no hints beyond the password length hint |
| **Loading** | Only exists as a *submitting* state (there is no data fetch on page load). Button shows `isLoading` (§1.5): `"Creating account…"`, both inputs get `disabled`, form gets `aria-busy="true"` |
| **Empty** | Not applicable — this is a form, not a data view. Noted explicitly rather than silently skipped, per the design-system checklist |
| **Error** | Server/network failure — `Alert` as specified above; retry re-enables the form and re-submits on click |
| **Disabled** | The **only** disabled control is the submit button while a request is in flight (see Loading). Its own label text is the "why" — no separate disabled-reason text needed because the reason is transient and self-evident from `"Creating account…"` |
| **Validation** | Per-field, inline, below the field, per the table above. Never only a top-of-page summary |
| **Mobile** | Full-width stacked fields and button, 44px targets, no horizontal scroll at 360px |
| **Desktop** | Centred 384px card, no second column (§0 decision) |

### Accessibility notes
- Focus order: Email → Password → password-visibility toggle → "Create account" button → "Log in
  instead" footer link. All native, no `tabIndex` overrides needed.
- Every input has a real `<label>` via `Label`/`FormField` — no `placeholder`-as-label anti-pattern.
- `aria-describedby` wires each input to its hint or error id (§1.3); `aria-invalid="true"` when a
  field has an error.
- The email-taken error is field-specific and is fine to announce via the field's own
  `aria-describedby` — no separate live region needed for it beyond what `FormField` already does
  (a screen reader announces the description when the input receives focus or on validation if the
  input already has focus; also render it with `aria-live="polite"` inside the error `<p>` so it's
  announced even if focus doesn't move, e.g. after a submit that fails without a blur event).
- The top-level `Alert` for server/network errors uses `role="alert"` (already built into `Alert`
  for `tone="danger"`), so it is announced immediately without a focus change.
- Contrast: `--color-danger` on `--color-surface`/white background must clear 4.5:1 for the error
  text (existing token, already used this way in `ReasonList`, no new colour introduced).
- Password toggle is a real `<button type="button">`, keyboard-operable, with the `aria-label`
  described in §1.4 — never only an icon with no accessible name.

## 3. Login page (BYTAN-13)

### User goal
"I want to log in to my account so I can get back into the assistant."

### Entry points
- Register page footer link: "Already have an account? Log in."
- Unauthenticated visitor redirected off a protected route (§6), with `?next=` preserved.
- Direct navigation to `/login`.
- Landing page "Log in" nav link (secondary CTA next to the primary "Get started").

### Exit points
- Success → the app's default authenticated route (currently `/`, see §0), or the `next`
  target if one was carried in the query string (§6).
- "New to BYTAN? Create an account" footer link → `/register`.
- Brand mark → public landing page `/`.

### Primary action
**"Log in"** button.

### Information hierarchy
1. Page title — "Log in to BYTAN".
2. The generic error, when present, **above** the fields (it is the most important thing on the
   screen the moment it exists — the student needs to know before re-reading their own input).
3. The two fields: Email, Password.
4. The primary button.
5. Footer link to Register.

Not on this screen: any hint about which of email/password was wrong (the entire point of BYTAN-13's
generic-error rule), an SDU-portal login option (explicitly a different system), "remember me"
(out of scope, §7).

### Layout — mobile / tablet / desktop
Identical shell rules to Register (§2) via the shared `AuthLayout` — single column on mobile, capped
384px card centred on wider viewports, no second column.

### Fields

| Field | Type | Label | Placeholder | Autocomplete | Required |
|---|---|---|---|---|---|
| Email | `<input type="email">` via `Input` | `"Email"` | none | `email` | yes |
| Password | `PasswordInput` | `"Password"` | none | `current-password` | yes |

No password-length hint here — length rules are a *registration*-time concern; at login the client
cannot know or enforce the account's actual password, so no format hint is shown, only "required."

### Validation — client-side (email shape and SDU domain; login can't validate credentials)

| Field | Rule | Error copy (exact) |
|---|---|---|
| Email | empty | `"Enter your email."` |
| Email | not a valid email shape | `"Enter a valid email address."` |
| Email | does not use the `@sdu.edu.kz` domain | `"Use an @sdu.edu.kz email address."` |
| Password | empty | `"Enter your password."` |

These are ordinary per-field `FormField` errors, shown on blur/submit exactly like Register — they
are about the input's format, not about whether the credentials are correct, so they do not violate
the generic-error rule (an invalid address is not "wrong email or password").

### The generic-error rule, made concrete

This is the load-bearing requirement of BYTAN-13. Concrete contract:

- **Exact copy, used for every failure cause without exception:** `"Incorrect email or password."`
- This single string is used whether the server says the email doesn't exist, the email exists but
  the password is wrong, or (if ever added) the account is disabled for a credentials-adjacent
  reason. **The frontend never branches on a server-provided reason code to pick different copy for
  this case.** If the API response ever includes a machine-readable `reason` field for this
  situation, the frontend must ignore it for copy purposes — that field would exist for logging /
  rate-limiting, not for user-facing differentiation. This is the one place in the spec where the
  frontend is instructed to *not* show the backend's literal reason, and it's intentional: showing it
  is exactly the account-enumeration leak BYTAN-13 forbids.
- **Where it renders:** `Alert` (`tone="danger"`, `role="alert"`) directly above the Email field,
  inside the card, below the title/subtitle. Not a toast (toasts can be missed and this blocks
  progress), not per-field.
- **Field treatment:** both Email and Password inputs get `aria-invalid="true"` and
  `aria-describedby` pointing at the alert's id — both fields equally, never just one, so the
  association itself carries no information about which field was the problem.
- Neither field's border/value is cleared on this error — the student's email is very likely correct
  and retyping it is friction; only guidance is to re-check both.
- Distinguish this from the client-side "Enter your email"/"Enter your password" presence errors
  above: those are per-field, appear before any request is made, and are allowed to be specific
  because "you left this blank" reveals nothing about any account.

### All eight states

| State | What is shown |
|---|---|
| **Default** | Empty Email and Password fields, no alert, button enabled |
| **Loading** | Submitting state only: button `isLoading` → `"Logging in…"`, inputs disabled, `aria-busy="true"`. (See §6 for the separate app-shell "checking existing session" loading state on page load/reload — that is not this page's loading state, it happens before this page would even render if a session already exists.) |
| **Empty** | Not applicable — form, not a data view |
| **Error** | The generic-credentials error above, or — for a non-credentials failure (network down, 500) — a separate `Alert` with title `"Could not log in"` and body `"Something went wrong. Try again."` / the `ApiError.message`, with a `"Try again"` action when retryable. These two error appearances are visually identical (same `Alert`, same position) but carry different copy — the generic-credentials one never includes a retry action (retrying with the same input will fail the same way; the productive action is fixing the input, not retrying) |
| **Disabled** | Submit button disabled only while in flight, same reasoning as Register |
| **Validation** | Per-field presence-only errors as above |
| **Mobile** | Full-width stacked fields, 44px targets |
| **Desktop** | Centred 384px card |

### Session persistence (BYTAN-13: "session survives page reload")

This spec fixes the **UI behaviour**, not the transport (cookie vs. token) — that is a backend/API
contract decision (`backend/app/schemas/`, not yet written, see §8). Whatever the mechanism:

- On every app load/reload, before the app shell decides what to render, it must attempt to resolve
  "is there a session," and while that resolution is pending, render the app-shell loading state
  described in §6 (skeleton header + skeleton content) — **not** a flash of the logged-out header
  followed by a flash of the logged-in one, and not a redirect to `/login` that then bounces back.
- Once resolved: authenticated → render the requested route (or the default route); unauthenticated
  → render `/login` (with `?next=` if the original request was a protected route).

### Accessibility notes
- Focus order: Email → Password → visibility toggle → "Log in" button → "Create an account" footer
  link.
- On submit failure, focus moves to the top-level `Alert` region (or the alert is announced via its
  `role="alert"` without requiring a focus move — either is acceptable; moving focus is preferred
  because the student's cursor was in a field and a screen-reader user benefits from landing
  somewhere that reads the error immediately) — pick one and be consistent; this spec recommends
  **do not steal focus from the field the student is actively typing in**, rely on `role="alert"`'s
  automatic announcement instead, since login errors arrive from a submit action (focus is already
  on the button at that point, not mid-typing) — so moving focus to the alert is safe and preferred
  here specifically.
- Both fields' `aria-invalid`/`aria-describedby` as specified above.
- Password toggle: identical contract to Register (§1.4).
- Contrast and target sizes: identical to Register.

## 4. Component mapping (consolidated)

| Spec element | Component |
|---|---|
| Page shell, brand mark, card, footer link slot | `AuthLayout` — new, `src/components/AuthLayout.tsx` (§1.6) |
| Card surface | `Card` — existing, `ui/Card.tsx` |
| Email / Password text entry | `Input` — new, `ui/Input.tsx` (§1.1) |
| Password field with show/hide | `PasswordInput` — new, `ui/PasswordInput.tsx` (§1.4), composes `Input` |
| Field label | `Label` — new, `ui/Label.tsx` (§1.2) |
| Label + input + hint/error + aria wiring | `FormField` — new, `ui/FormField.tsx` (§1.3) |
| Submit button, all states | `Button` — existing, add `isLoading` prop (§1.5) |
| Server-error / generic-credentials-error banner | `Alert` — existing, `ui/Alert.tsx`, `tone="danger"` |
| Footer navigation links ("Log in instead", "Create an account") | plain `<Link>` styled `text-[var(--color-primary)] underline`, same pattern as `NotFoundPage.tsx` — no new primitive |
| Loading spinner glyph | `Loader2` from `lucide-react`, used only inside `Button` (§1.5) |
| Password toggle icons | `Eye` / `EyeOff` from `lucide-react` |
| Field error icon | `CircleAlert` from `lucide-react`, same icon `ReasonList.tsx` already uses for a blocking reason |
| App-shell logged-in identity + logout | `UserMenu` — new, `src/components/UserMenu.tsx` (§1.7) |
| App-shell loading (session check) | `Skeleton` — existing, `ui/Skeleton.tsx`, shaped to the header + content layout |

## 5. Copy reference (all exact strings, for engineer to paste)

Register:
- `"Create your BYTAN account"`
- `"Register with your email to start comparing courses and building your schedule."`
- `"Email"` / `"Password"`
- `"At least 8 characters."`
- `"Enter your email."` / `"Enter a valid email address."` / `"Use an @sdu.edu.kz email address."`
- `"Enter a password."` / `"Password must be at least 8 characters."`
- `"This email is already registered."` / `"Log in instead"`
- `"Could not create your account"` / `"Something went wrong. Try again."` / `"Try again"`
- `"Create account"` / `"Creating account…"`
- `"Already have an account? Log in"`

Login:
- `"Log in to BYTAN"`
- `"Use your BYTAN account to see your courses, eligibility and timetable."`
- `"Email"` / `"Password"`
- `"Enter your email."` / `"Enter a valid email address."` / `"Use an @sdu.edu.kz email address."` / `"Enter your password."`
- `"Incorrect email or password."` (the one generic string — see §3)
- `"Could not log in"` / `"Something went wrong. Try again."` / `"Try again"`
- `"Log in"` / `"Logging in…"`
- `"New to BYTAN? Create an account"`

Shared (app shell, §6):
- `"Log out"` / `"Logging out…"`
- `"Log in"` (nav CTA, logged-out header)
- `"You need to log in to see this."` (protected-route redirect explanation, shown on `/login` when
  arriving via `next`)

Password visibility toggle (both screens): `"Show password"` / `"Hide password"` (accessible name
only, no visible text).

## 6. Supporting pieces — app shell, logout, protected routes

### 6.1 `AppLayout` — logged-out state (retired, BYTAN-80)

Right now `AppLayout.tsx` always renders the authenticated nav (`Courses`) with no auth awareness at
all. It needs two states:

**Logged-out header:** brand mark (unchanged), no `Courses` nav item (there is nothing behind it to
show), right side gets two actions: `"Log in"` (`Button variant="ghost" size="sm"`, links to
`/login`) and `"Get started"` (`Button variant="primary" size="sm"`, links to `/register`) — this
mirrors the landing page's primary/secondary CTA pairing.

In practice, a logged-out visitor should rarely see this header at all: `/courses` (and any future
authenticated route) becomes a **protected route** (§6.3), so the logged-out header only appears on
truly public pages if any exist beyond the landing page. Specify it anyway so the frontend engineer
has a defined state rather than guessing what an unauthenticated `AppLayout` looks like.

### 6.2 `AppLayout` — logged-in state (retired, BYTAN-80)

Unchanged nav (`Courses`, and whatever is added later), plus `UserMenu` (§1.7) on the right showing
the signed-in student's email and a `"Log out"` button.

**Logout behaviour:** clicking `"Log out"` sets `isLoggingOut`, calls the logout action, then
redirects to `/login` regardless of success/failure of the network call (a logout that "fails" client
side should still drop local session state — the student's intent is to leave, don't trap them). No
confirmation dialog — logout is non-destructive and reversible by logging back in.

### 6.3 Unauthenticated visitor on a protected route

- Every authenticated route (`/`, and future routes) requires a resolved session.
- If the session check (§3, "Session persistence") resolves to *no session*: redirect to
  `/login?next=<original path + query>`, URL-encoded.
- On `/login`, if a `next` param is present, render an additional line above the form (inside
  `AuthLayout`'s subtitle area, `text-sm text-[var(--color-fg-muted)]`):
  `"You need to log in to see this."` — this answers "why am I here" rather than leaving the
  redirect unexplained, consistent with the design system's rule that an empty/blocked state always
  says why.
- After successful login, redirect to the decoded `next` path if present and same-origin/relative;
  otherwise the default authenticated route (§0).
- While the session check is unresolved (page just loaded/reloaded): render a full app-shell
  **loading** state — header skeleton (`Skeleton` shaped like the header bar) plus a content-area
  skeleton — rather than either the logged-out or logged-in header, and rather than an immediate
  redirect. This prevents the flash described in §3.

### 6.4 All eight states, app shell

| State | What is shown |
|---|---|
| **Default** | Logged-in header + nav + `UserMenu`, or logged-out header + Log in/Get started, once session state is known |
| **Loading** | Header + content skeleton while the session check is in flight (§6.3) |
| **Empty** | Not applicable at the shell level |
| **Error** | Session check itself fails (network down on load) — treat as unauthenticated (redirect to `/login`) rather than blocking the whole app on a shell-level error banner; the login page's own error states (§3) cover a subsequent failed login attempt |
| **Disabled** | `"Log out"` disabled only while a logout request is in flight, label says `"Logging out…"` |
| **Validation** | N/A — no form at shell level |
| **Mobile** | Header stays a single row; if the nav + `UserMenu` no longer fit one row at 360px, `UserMenu` collapses to just the `"Log out"` button (drop the visible email, keep it in the button's accessible context via nothing extra needed — email is not critical information to keep visible at the smallest width) |
| **Desktop** | Unchanged from tablet, just more margin — `max-w-5xl` container already in place in `AppLayout.tsx` is kept |

## 7. Explicitly out of scope

These are real, expected features that are **deferred**, not designed here, because neither BYTAN-12
nor BYTAN-13 asks for them:

- **SDU single sign-on.** BYTAN-13's constraint is explicit: our own accounts, not SDU SSO. No "Log
  in with SDU" button, no OAuth redirect, anywhere on either screen.
- **Password reset by email.** No "Forgot password?" link on the Login screen. Adding one implies an
  email-sending flow, a reset-token schema, and a new screen — none of that exists yet and CLAUDE.md
  §4/§8 requires a human to authorize anything sent outward (an email) before it's built.
- **Email confirmation link.** Register's QA scenario 1 goes straight from submission to "account
  created → redirected to the login page" — no "check your email to confirm" interstitial. An
  unconfirmed-account state is not designed here.
- **"Remember me."** Not mentioned in either story. BYTAN-13 already requires the session to survive
  a reload unconditionally (that's the baseline, not an opt-in checkbox), so a "remember me" toggle
  would only be meaningful if the default were a short-lived session — which isn't what's asked for.
  If a future story wants a *shorter* default session with an opt-in extension, that's a new spec.

## 8. Backend / contract gaps to flag

As of this writing, `backend/app/schemas/auth.py` and `backend/app/api/routes/auth.py` exist in the
working tree but are **uncommitted** and cover **registration only** (`POST /auth/register`,
`RegisterRequest{email, password}` with `min_length=8` on the password, `AccountRead` response,
`409` with `code: email_already_registered` on a duplicate email) — this already matches §0's and
§2's password-length and email-conflict decisions above, which is confirmation the two are
consistent, not something this spec depended on. There is still no login, logout or session/"who am
I" endpoint anywhere in `backend/app/api/routes/` or `backend/app/schemas/`, and the generated client
(`frontend/src/api/generated/`) has not been regenerated to include even the register endpoint yet.
This spec assumes the following contract will exist before frontend implementation of Login (§3) and
the app-shell session handling (§6) starts (this is a statement of what the UI needs, not a decision
about how the backend implements it — that's a separate backend issue per CLAUDE.md §4, "contract
changes start in `backend/app/schemas/`"):

- `POST /auth/register` — already in progress as described above; frontend should regenerate the
  client against it rather than the endpoint being re-specified here.
- `POST /auth/login` — body `{ email, password }` → success sets/returns whatever session mechanism
  the backend chooses (cookie vs. token — frontend is agnostic per §3), `401` for **any** credentials
  failure with **no distinguishing detail** the frontend is allowed to surface (the backend itself
  should avoid leaking which field was wrong in its response, not just rely on the frontend to hide
  it — this is a backend-side hardening note, not just a copy note).
- `POST /auth/logout` — invalidates the session.
- `GET /auth/session` (or equivalent "who am I") — used by the app shell on load/reload to resolve
  §3/§6.3's session check.
- Password hashing (never plain text, per BYTAN-12's constraint) is entirely a backend concern — no
  UI implication beyond the fact that the client should never do anything with the password value
  except send it once over the request body (no client-side hashing, no logging it, no including it
  in any error report).

None of the above exists in the codebase today. This is flagged as a prerequisite backend issue, not
something the frontend spec works around with a fake client-side auth state.
