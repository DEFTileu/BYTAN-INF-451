# Account menu

Spec for the account/avatar menu. Product surface — restrained and dense, not expressive
(`.claude/skills/design-system/SKILL.md`).

Modelled on Jira's account menu in *structure* only: an account header, then `Profile`, `Settings`,
`Theme` (submenu), `Log out`. Where Jira has data BYTAN does not have, and features BYTAN has not
built, this spec says so on screen rather than borrowing the shape and filling it with fiction.

## Goal

Let the student reach their own account — who they are signed in as, their profile, and the way out
— from wherever they are, without leaving the screen they are working on.

## Primary action

**Open the menu.** Exactly one control: the avatar trigger. Inside the menu the single most
important item is `Profile` — it is the only item that leads somewhere real today, and it is first.
`Log out` is deliberately *not* the primary: it is destructive-adjacent, and making it the loudest
thing in an account menu is how a student loses a half-built timetable during a registration window.

## Information hierarchy

1. **Who you are signed in as** — the email, in the header. This is the whole reason a student opens
   an account menu at all: confirming the session belongs to them before they trust a verdict.
2. **Profile** — the one destination that exists.
3. **Settings**, **Theme** — present because the menu's shape promises them, both honest about
   having nothing behind them yet.
4. **Log out** — last, separated by a divider.

Deliberately **not** on this menu: notification settings, language, keyboard shortcuts, help,
"invite a teammate", a plan or billing row, an avatar upload, anything about the SDU portal
account. None of those exist, and a menu of dead rows is worse than a short menu.

## What the header can show, given what exists

`AccountRead` (`frontend/src/api/generated/types.gen.ts:12`) is exactly three fields: `id`, `email`,
`created_at`. There is no display name and no avatar URL.

| Slot | What renders | Why |
|---|---|---|
| Avatar | the `UserRound` Lucide glyph on a `--color-primary`/15 circle, `--radius-full`, 36px | Reuses the treatment already on the assistant's sidebar link (`RegistrationAssistantPage.tsx:~360`), so the trigger and the menu header are visibly the same identity. |
| Identity line 1 | the full email, weight 500, `--text-sm` | It is the only identity BYTAN holds. Jira's name line has no counterpart here, so the email is promoted into it rather than a second line being invented above it. |
| Identity line 2 | `Account created <date>`, `--text-xs`, `--color-fg-muted` | Uses the one remaining real field. It answers "is this the account I made?" — the same trust job the profile screen does for the transcript. |

Three things are explicitly ruled out:

- **No letter monogram.** Deriving `A` from the email's local part looks like initials, which
  implies a name BYTAN does not have. A generic person glyph claims nothing.
- **No gravatar or any third-party avatar fetch.** It would leak the email (a hash of it) to an
  outside service on every page load — CLAUDE.md §11.
- **No `id` on screen.** It is an internal join key; showing it invites someone to treat it as a
  student number. Same decision as the profile's handle (`docs/design/student-profile.md`, Privacy).

> **Backend gap, separate issue.** A display name would need `AccountRead` to gain a field, which
> starts in `backend/app/schemas/` and regenerates the client (`api-contract`). The UI does not fake
> it in the meantime.

## Two triggers, two surfaces, one menu

The menu content is identical on both. Only the trigger and the anchoring differ.

### A. Navbar shell — replaces `UserMenu`

`frontend/src/components/UserMenu.tsx` today renders the email as text plus a `Log out` button, and
its own doc comment says "Deliberately no dropdown — logout is the only thing to put in one today".
That is no longer true: there are four items. **Replace the component**, keep its call site in
`AppLayout.tsx` and its two props' intent (`email`, and logout with its in-flight flag).

- Trigger sits where `UserMenu` sits: `ml-auto` in the header row.
- At `sm` and up the trigger is avatar + truncated email (max `12rem`) + a `ChevronDown`, so the
  header does not lose the identity it shows today.
- Below `sm` the trigger collapses to the avatar alone — the same reasoning `UserMenu` already
  documents for dropping the email at 360px. The email is not lost, it moves into the menu header,
  which is strictly better than today's behaviour.
- Anchored below the trigger, right-aligned to it.

### B. Assistant workspace — replaces the sidebar's direct profile link

The sidebar's bottom entry (`RegistrationAssistantPage.tsx:~350`) is a `<Link to={PROFILE_PATH}>`
today. It becomes the menu trigger, keeping its avatar, its `min-h-11` row and its two-line label.
The label's first line changes from `Your profile` to `Your account` — it opens the account menu
now, and the profile is one item inside it. The second line changes from
`Program, credits, transcript` (which described the profile page, not the menu) to the email,
truncated — the identity belongs on the trigger now.

When the sidebar is collapsed to its 68px rail the trigger is the avatar alone, exactly as the link
it replaced behaved. That is what the `collapsed` prop is for; the accessible name carries the
identity at both widths, so the collapsed rail is never a nameless icon.

Consequences, stated so they are decisions rather than regressions:

- **The profile is one click further away** (trigger → `Profile`). Accepted: the trigger stops being
  a single-purpose link and becomes the account surface the whole app needs. `Profile` is the first
  item, and it is where the keyboard lands when the menu opens, so it stays a two-keystroke path.
- **The trigger is now a `<button>`, not an `<a>`.** It opens a menu, which is an action. The
  navigation stays an `<a>` — the `Profile` *item* is a `<Link>`.

#### Anchoring out of a clipping, blurred island

`.workspace-island` sets `overflow: hidden` (`frontend/src/styles/workspace.css`). An
absolutely-positioned panel inside the sidebar **will be clipped**, and `backdrop-filter` on the
island also creates a containing block that a nested fixed element cannot escape. So:

- The menu panel renders through a **React portal into `document.body`**, outside both islands.
- It is `position: fixed`, with its coordinates computed from the trigger's
  `getBoundingClientRect()` at open time.
- **Opens upward** on this surface — the trigger is at the bottom of a full-height rail. Rule: open
  above the trigger when the panel's height would not fit below it, and flip back otherwise. Same
  rule handles the navbar trigger near a short viewport.
- Horizontally the panel is left-aligned to the trigger on the workspace surface (the rail is at the
  left edge) and right-aligned on the navbar. In both cases it is clamped to stay ≥ 8px inside the
  viewport.
- The panel is a `--color-surface` panel with `--color-border` and `--radius-md` — **not** glass. It
  is a transient overlay carrying words the student must read; `backdrop-filter` behind small text is
  how a menu becomes unreadable over a timetable grid. It takes `--shadow-md`, the overlay shadow.
- The panel does **not** follow the trigger on scroll. It closes on scroll of any ancestor and on
  viewport resize, which is cheaper and less surprising than tracking.

## Menu contents

| Item | Element | Icon | State |
|---|---|---|---|
| Account header | `<div role="presentation">`, not an item | avatar | never focusable, never activatable |
| `Profile` | `<Link to={PROFILE_PATH}>` `role="menuitem"` | `UserRound` | enabled |
| `Settings` | `<div role="menuitem" aria-disabled="true">` | `Settings` | **disabled**, with reason text |
| `Theme` | `<button role="menuitem" aria-haspopup="menu">` | `Sun`/`Moon` per effective theme | enabled — the submenu opens and is informative |
| — divider — | `<div role="separator">` | | |
| `Log out` | `<button role="menuitem">` | `LogOut` | enabled; in-flight state below |

Icons are Lucide, 16px, `aria-hidden`, `--color-fg-muted`. No emoji.

### `Settings` — disabled, and it says why

```
[⚙] Settings
    No settings to change yet
```

The reason is a second line inside the item, `--text-xs`, `--color-fg-subtle`. Not a tooltip: the
design system requires the reason in text next to the control, and a tooltip is unreachable on a
phone anyway. The item keeps its full height and its icon so the menu does not visibly restructure
when a settings screen later arrives.

It is `aria-disabled="true"` rather than removed from the tree, so a screen reader user hears that
the row exists and why, instead of wondering whether they missed it.

### `Theme` — a submenu that reports rather than pretends

Today the theme is **entirely** `prefers-color-scheme`: `frontend/src/index.css` has a
`@media (prefers-color-scheme: dark)` block and there is no `data-theme` override anywhere in
`frontend/src/` (verified by grep). Nothing in the app can change the theme.

So the submenu shows the truth and marks the alternatives unavailable:

```
Theme
  Following your device                 ✓
  Currently: Dark
  ──────────────────────────────────────
  Light
    Not available yet — BYTAN follows
    your device setting
  Dark
    Not available yet — BYTAN follows
    your device setting
```

- **`Following your device`** is the only item with a check mark, and the check mark is accompanied
  by the words "Following your device" — a tick alone would be colour/shape carrying meaning. It is
  `aria-checked="true"` on `role="menuitemradio"`.
- **`Currently: Dark` / `Currently: Light`** is the second line *of the `Following your device`
  item*, so a screen reader announces it with the option it qualifies rather than as a loose row. It
  is read from
  `window.matchMedia('(prefers-color-scheme: dark)')` and updates live via its `change` listener, so
  a student who flips their OS theme with the menu open sees it move. This is a fact about the
  browser, not a preference BYTAN stores.
- **`Light` and `Dark`** are `role="menuitemradio"`, `aria-checked="false"`, `aria-disabled="true"`,
  each with its reason in text. They are not clickable and do not silently no-op — the failure mode
  this avoids is a student choosing Light, seeing nothing happen, and concluding the app is broken.

> **What would make this real.** `frontend/src/index.css` needs the dark values lifted out of the
> bare `@media (prefers-color-scheme: dark)` block into a layer that a `data-theme` attribute on
> `<html>` can also select — i.e. `:root[data-theme='dark']` and a
> `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) }` guard — plus somewhere to
> persist the choice. That is a follow-up issue, not something this menu does. Until it exists, the
> three items above are the honest UI.

### `Log out` — preserving the existing in-flight behaviour

`frontend/src/features/auth/useLogout.ts` already works and is already wired in `AppLayout`
(`logoutMutation.isPending` → `UserMenu`'s `isLoggingOut`). Keep all of it:

- On activation the item label becomes `Logging out…`, gets `aria-busy="true"`, and shows the
  `Loader2` spinner in the icon slot.
- **The menu stays open** while the request is in flight. Closing it would leave the student on a
  screen with no feedback at all. Every other item becomes `aria-disabled` for the duration — the
  session is already gone client-side (`onSettled` writes `null` to `ACCOUNT_QUERY_KEY`), so
  navigating to `Profile` mid-flight is meaningless.
- The navigation to `LOGIN_PATH` on settle stays in `AppLayout`'s handler and must be replicated for
  the workspace trigger. The menu component takes `onLogout` and `isLoggingOut` props and owns
  neither — same contract `UserMenu` has today.
- A logout that fails on the network still ends the session locally, per `useLogout`'s own comment.
  So there is **no error state on this item**: there is no outcome where the student is told logout
  failed and left signed in.

## Interaction contract

There is no Dropdown, Popover or Menu in `frontend/src/components/ui/`, and no Radix or other
headless dependency in `frontend/package.json`. This is the behaviour that has to be built.

### Opening

| Input on the trigger | Result |
|---|---|
| Click / tap | Opens. Focus moves to the **first enabled item** (`Profile`). |
| `Enter` / `Space` | Opens, focus on the first enabled item. |
| `ArrowDown` | Opens, focus on the first enabled item. |
| `ArrowUp` | Opens, focus on the **last** enabled item (`Log out`). |

The trigger carries `aria-haspopup="menu"`, `aria-expanded`, and `aria-controls` pointing at the
panel's id.

It also keeps handling keys **while the menu is open and focus is still on it**. Focus normally
moves into the panel on open, but WAI-ARIA allows a pointer-opened menu to leave it on the trigger,
and a panel that cannot take focus (it is `visibility: hidden` until it has been measured) leaves it
there too. Without this the arrows and `Escape` reach no handler at all and the entire keyboard
model is dead for anyone who opened the menu with a mouse. From the trigger, `ArrowDown`/`Home` land
on the first item, `ArrowUp`/`End` on the last, and `Escape` closes.

### Within the menu

| Key | Result |
|---|---|
| `ArrowDown` / `ArrowUp` | Move to the next/previous **enabled** item; wraps at both ends. Disabled items are skipped by arrow navigation but remain in the accessible tree. |
| `Home` / `End` | First / last enabled item. |
| `Enter` / `Space` | Activate the focused item. On `Theme`, opens the submenu and focuses its first item. |
| `Escape` | Close the menu, return focus to the trigger. |
| `Tab` / `Shift+Tab` | Close the menu, then let the browser move focus normally from the trigger. A menu is a single tab stop; arrows move inside it. |
| Typing a letter | Not implemented. Four items do not need typeahead, and a half-working one is worse than none. |

Focus is managed with **`tabindex="-1"` on every item and `tabindex="0"` on the trigger only**
(roving focus is unnecessary at four items; the panel moves DOM focus directly).

### Submenu (`Theme`)

| Input | Result |
|---|---|
| `ArrowRight`, `Enter`, `Space` on `Theme` | Open, focus the first submenu item (`Following your device`). |
| `ArrowLeft`, `Escape` in the submenu | Close the submenu, focus returns to `Theme`. The parent menu stays open. |
| `ArrowDown`/`ArrowUp` in the submenu | Move among **all three** items, including the disabled ones — a student must be able to reach `Light` to hear why it is unavailable. This is the deliberate exception to "arrows skip disabled". |
| Hover on `Theme` (**mouse** pointer, ≥ `sm`) | Opens after ~150ms; closes when the pointer leaves both `Theme` and the submenu. Hover never *moves focus*. Guarded on `pointerType === 'mouse'`: a touch pointer fires enter → down → up → leave → click, so an unguarded hover made the submenu impossible to open by tap on a touch laptop. A hover-out while focus is inside the submenu returns focus to `Theme` first — unmounting the focused element drops focus to `<body>`, from where a portalled menu receives no keys at all. |
| `ArrowDown`/`ArrowUp` on the parent menu while the submenu is open | Closes the submenu and moves in the parent. |

The submenu is a nested `role="menu"` labelled by the `Theme` item. It opens to the side on desktop
(flipping left when it would leave the viewport) and **inline, expanded in place, below `Theme`** at
mobile widths — a side-flyout at 360px has nowhere to go. In the inline form `Theme` behaves as a
disclosure: `aria-expanded` on it, and the items indented one step (`pl-8`).

### Dismissal

Closes on: `Escape`; a click or tap outside the panel and the trigger; activating any enabled item
except `Theme`; scroll of an ancestor; viewport resize; route change. Clicking the trigger while
open closes it (and does not immediately reopen).

The outside-pointer dismissal is bound to **`pointerup`, not `pointerdown`**. The browser moves
focus to whatever was pressed on `mousedown`, which falls between the two — closing on the way down
restores focus to the trigger and then loses it again, which breaks the focus return below.

A scroll *of the panel itself* is not an ancestor scroll and does not dismiss; below `sm` the panel
scrolls when it is taller than the viewport (see **mobile**).

> **The session becoming `null` is deliberately not a close trigger here.** It was listed in an
> earlier draft of this spec and has been struck: the component takes `email` as a prop and owns no
> session by design, and both call sites already render it only while `account` exists, so it
> unmounts with the panel rather than closing it. In both surfaces the session ending is a logout,
> whose handler navigates to `LOGIN_PATH` on settle — so the student lands on a new page, which is
> the route-change case, with the focus rule that case already carries.

**Focus returns to the trigger on every close except a route change** — after `Profile` the student
is on a new page and focus belongs to that page's heading, not to a trigger that may no longer
exist. On the mobile backdrop dismissal, focus returns to the trigger too.

The panel is **not** a modal dialog and takes no `aria-modal`: it does not trap focus, and content
behind it is not marked hidden. It is a menu.

### Motion

Opening is a state change, so it may animate, but there is no token for it: `--animate-ask`,
`land`, `pop`, `drawer` and `veil` are all claimed for other meanings (`index.css`). Per the design
system, **add one token rather than a bespoke keyframe** — `--animate-menu`, ~140ms, `--ease-fluid`,
opacity plus a 4px `translate3d` from the anchored edge. The direction is the one thing the
keyframe cannot know, so the menu passes it in a `--menu-enter-offset` variable rather than the
token being split in two. `transform` and `opacity` only. Nothing
animates on close: a menu that lingers on the way out feels slow, and the student has already moved
on. `prefers-reduced-motion` is neutralised globally by the block at the bottom of `index.css`, and
the menu must be entirely usable with motion off — which it is, since the animation carries no
information the panel's presence does not.

## The eight states

| State | Behaviour |
|---|---|
| **default** | Closed: the trigger only. Open: header, `Profile`, `Settings` (disabled), `Theme`, divider, `Log out`. |
| **loading** | **Cannot occur.** Both triggers live behind `ProtectedRoute` (`frontend/src/routes/index.tsx`), which resolves the session before `AppLayout` or the assistant mounts, and `useAccountQuery` has `staleTime: Infinity` — so `account` is populated at first paint and there is nothing to skeleton. The one in-flight state that does exist is `Log out`, specified above. |
| **empty** | **Cannot occur.** The menu's items are a fixed list in the source, not data. There is no query behind it that can come back with nothing. |
| **error** | **Cannot occur** on the menu itself. There is no fetch here; `Log out` has no user-visible failure by design (see above). If the session query were ever to fail, `ProtectedRoute` has already redirected to `/login` and the trigger is not on screen. |
| **disabled** | The trigger is never disabled. `Settings` is permanently disabled with its reason in text. `Theme`'s `Light`/`Dark` are disabled with their reason in text. Every other item is temporarily `aria-disabled` while logout is in flight. No disabled state anywhere relies on a tooltip or on reduced opacity alone — each carries words. |
| **validation** | **Cannot occur.** No input, no form, nothing to validate. |
| **mobile** | ≥ 360px. Trigger is the avatar alone in the navbar (44×44 hit area) and the full row in the sidebar drawer. The panel is `position: fixed`, `calc(100vw - 16px)` wide up to a `20rem` cap, anchored 8px from the viewport edge. Every item is ≥ 44px tall — `Settings` and the disabled theme items are taller because of their reason lines, which is fine. A `--color-fg`/20 backdrop (`--animate-veil`) sits behind the panel so a tap anywhere dismisses it, matching the assistant's existing drawer behaviour. The `Theme` submenu is inline, never a flyout — which makes the panel grow, so below `sm` it takes a `max-height` of the viewport minus the 8px gutters and scrolls itself. It is also re-measured when its own content changes height: an upward-opening panel is anchored by its top, and without that the expanded submenu pushed `Log out` off the bottom of a 640px-tall phone with no way to reach it. |
| **desktop** | Panel is a fixed `18rem` wide — a menu is a list of short labels and extra width only pushes the icon away from its text. The extra viewport width is used by *anchoring precisely to the trigger* rather than by growing the panel; that is the comparison this surface needs (which account, on which screen), and there is nothing here to compare side by side. The `Theme` submenu flies out to the side, so the parent menu stays readable underneath it — flipping horizontally when it would leave the viewport, and aligning its *bottom* to `Theme` instead of its top when it would run off the bottom (which it does on the assistant, where the trigger sits at the foot of a full-height rail). |

## Component mapping

### Reused as-is

| Element | Existing |
|---|---|
| `Log out` in-flight spinner | `Loader2` from `lucide-react`, exactly as `frontend/src/components/ui/Button.tsx` uses it |
| All icons | `lucide-react` — `UserRound`, `Settings`, `Sun`, `Moon`, `LogOut`, `ChevronDown`, `ChevronRight`, `Check` |
| `Profile` destination | `PROFILE_PATH`, `frontend/src/routes/paths.ts` |
| Logout behaviour | `frontend/src/features/auth/useLogout.ts`, unchanged |
| Identity source | `useAuth()` → `account.email`, `account.created_at` |
| Class merging | `cn`, `frontend/src/lib/cn.ts` |
| Workspace trigger row | the existing `min-h-11` / `rounded-xl` / `size-9` avatar treatment already in `RegistrationAssistantPage.tsx` |
| Focus ring | the global `:focus-visible` rule in `index.css`. No per-item ring. |

### Deliberately not reused

- **`Button`** for the menu items. A menu item is a full-width left-aligned row with an icon column
  and an optional second line; `buttonClassName` centres its content and fixes its height. Items get
  their own row class inside the menu component — this is not a second Button, it is a different
  control.
- **`Card`** for the panel. `Card` is an opaque content container; an overlay needs `--shadow-md` and
  fixed positioning. Also the reason `workspace.css` already documents for not using `Card` inside an
  island.
- **`.workspace-panel`** for the panel. It is glass, and small text over a timetable through
  `backdrop-filter` is unreadable.
- **`Badge`** for the theme's current value. `Currently: Dark` is a sentence, not a status chip.

### New — each justified

| New | Where | Why nothing existing fits |
|---|---|---|
| `Menu` (+ `MenuItem`, `MenuSeparator`, `MenuLabel`, `MenuSub`) | `frontend/src/components/ui/` | There is no dropdown, popover or menu primitive in `ui/`, and no headless dependency in `package.json`. The keyboard model, portal, flip logic and dismissal above are the primitive's contract; writing them inside `AccountMenu` guarantees a second, drifting copy the first time anything else needs a menu. No domain knowledge, no fetching. |
| `AccountMenu` | `frontend/src/components/` | The BYTAN-specific composite: the header from `AccountRead`, the four items, the theme submenu's copy. Feature-agnostic, used by two unrelated surfaces, so it belongs beside `UserMenu` rather than inside `features/auth/`. Takes `email`, `createdAt`, `onLogout`, `isLoggingOut`, a `trigger` variant of `'navbar' | 'workspace'`, and `collapsed` (workspace only — the 68px rail shows the avatar alone). |
| `useEffectiveColorScheme` | `frontend/src/lib/` (or `hooks/`) | Reads `prefers-color-scheme` and subscribes to its `change` event. Trivial, but it is the one piece that keeps the `Theme` submenu honest, and it will be exactly what a real theme switcher later builds on. |
| `--animate-menu` | `frontend/src/index.css` | The five existing product motion tokens each mean something else. A bespoke `@keyframes` in the component is a review finding. |

**`UserMenu.tsx` is deleted**, not left beside `AccountMenu`. Two components rendering the signed-in
identity is the "second Button" failure the design system names, and its doc comment is now wrong.
Its test coverage moves to the new component; `AppLayout.test.tsx` needs updating for the trigger.

## Accessibility notes

- **Roles.** Trigger: `<button aria-haspopup="menu" aria-expanded aria-controls>`. Panel:
  `role="menu"` with `aria-labelledby` pointing at the trigger. Items: `role="menuitem"`, except the
  three theme options which are `role="menuitemradio"` with `aria-checked`. Divider:
  `role="separator"`. The account header is `role="presentation"` — it is not an item, so it must not
  land in the item count a screen reader announces ("menu, 4 items").
- **Focus order.** The trigger is one tab stop in the header's natural order — in `AppLayout` after
  the nav links, in the sidebar after the conversation list. Inside the menu, focus moves only by
  arrow keys, and every item is `tabindex="-1"`.
- **Focus return.** Guaranteed on `Escape`, outside click, backdrop tap, and scroll dismissal. This
  is the single most commonly broken thing in a hand-built menu and should have a test of its own.
- **The disabled reasons are the accessible name's tail**, not `title` attributes: the item's text
  content is `Settings No settings to change yet`, so the reason is announced with the item. An
  `aria-disabled` row with a silent reason is the failure this avoids.
- **The submenu is announced** by `aria-haspopup="menu"` + `aria-expanded` on `Theme`, and the nested
  `role="menu"` is labelled `Theme`. In the mobile inline form the same attributes make it a
  disclosure, which is what it visually is.
- **`Log out`'s in-flight state is announced** by `aria-busy` plus the label change to
  `Logging out…` — the spinner is `aria-hidden`, so the text is doing the work.
- **Live region.** The menu needs none: every result is either a focus move, a label change, or a
  route change, all of which are announced natively. The design system's live-region rule is about
  async results arriving off-focus, and nothing here does that. Stated so it reads as a decision.
- **Colour alone carries nothing.** The check mark on `Following your device` sits next to those
  words; the effective theme is spelled out as `Currently: Dark`; a disabled item is dimmed *and*
  carries its reason in text. Remove all colour from this menu and every state is still legible.
- **Contrast.** Reason lines use `--color-fg-subtle`, which clears 4.5:1 on `--color-bg` in both
  themes — but the panel is `--color-surface`, so the pairing must be re-checked there rather than
  assumed. If it does not clear, the reason lines move up to `--color-fg-muted`; a disabled row's
  reason is the one text on screen that must not be hard to read.
- **Touch targets** are ≥ 44px on every item at every width, matching `.workspace-icon`'s floor.

## Open questions for the team

1. **Does the navbar surface survive?** `docs/design/student-profile.md` already flags that BYTAN has
   two navigation worlds and one will give. If `AppLayout` is retired, the `'navbar'` trigger variant
   goes with it. Building the menu surface-agnostic is the hedge.
2. **`Account created <date>`** in the header — kept because it is real and it serves trust, but it
   is the least load-bearing line in this spec. If the team finds it noise, the header drops to the
   email alone and nothing else changes.
