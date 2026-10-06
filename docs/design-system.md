# Design system — BYTAN

BYTAN is an academic **decision-support** tool used under deadline pressure during a registration
window. The student is comparing options, hitting walls ("why can't I take this?") and trying to
finish. Every design choice is judged against that, in this order:

1. **Clarity** — can the student tell what this screen is for in two seconds?
2. **Decision support** — does it help compare options, or only display them?
3. **Conflict visibility** — is a problem impossible to miss?
4. **Trust** — is it obvious where a number came from?
5. **Explainability** — is "why?" answered in place, not in a tooltip nobody opens?
6. **Speed** — how many clicks from question to answer?
7. **Accessibility** — WCAG 2.1 AA.
8. **Responsive** — usable on the phone a student actually registers from.

## Two surfaces

BYTAN has two kinds of screen, and they are judged by different rules. **Which surface am I on** is
the first design question — before tokens, layout or motion, and before any argument about taste.

| | **Public surfaces** | **Product surfaces** |
|---|---|---|
| Where | `/`, `/login`, onboarding, and any marketing or course-project page | everything behind auth: catalog, eligibility, timetable builder, recommendations, assistant |
| Who is there | a visitor deciding whether BYTAN is worth their time | a student mid-task inside a registration window |
| Their job | understand what this is and whether to trust it | finish, and find out why a course is locked |
| Our job | explain and convince | get out of the way |
| Register | expressive, brand-led, art-directed | restrained, dense, predictable |
| Motion | may decorate | must mean something |

**Public surfaces = expressive marketing design. Product surfaces = functional motion and clarity.**

A screen does not get to be both. The moment a surface shows real course, eligibility or timetable
data for the signed-in student, it is a product surface and the restrained rules apply in full —
whatever its route. A landing page may *mock up* those components; that is still a public surface,
because nothing on it is the student's own data.

## Public surfaces

Expressive design is allowed here, and expected. This is the only place BYTAN gets to have a voice.

Allowed, and encouraged where it serves the story:

- gradients, glow, mesh and radial light; grain, noise and texture; layered transparency and depth
- hero sections, oversized display typography, asymmetric and grid-breaking composition
- decorative motion: staggered entrances, scroll-triggered reveals, parallax, hover choreography,
  ambient loops
- product mockups and interface illustrations that look like real BYTAN screens

What does not change, even here — this is the floor, not a style:

- **Tokens, not literals.** A hex value in a component is still a review finding. A new brand colour
  is a new semantic token in `index.css`, added once and reused.
- **The accessibility floor below applies unchanged.** Contrast, focus rings, real semantics, one
  `<h1>`, keyboard order, and `prefers-reduced-motion`.
- **The performance rules in Motion apply unchanged.** An expressive page still has to open on a
  mid-range phone on campus wifi.
- **Nothing may delay the task.** On `/login` the fields are typeable and the submit
  button clickable from the first frame, no matter what is still animating around them.
- **No claim the product does not make.** Marketing copy on a public surface is held to the same
  standard as a deliverable (CLAUDE.md §12): we must be able to defend it to the instructor. Mocked
  data in an illustration must be obviously illustrative, never presented as a real student's
  record.

### Public landing direction

The public landing page is allowed to feel more like a polished AI/SaaS product than the logged-in
student workspace. Current direction, agreed on 2026-09-21: **purple is the primary brand colour**.
Earlier blue-only landing ideas are deprecated.

Use this mood for the landing page:

- dark academic SaaS base: deep navy / near-black background
- primary brand accent: violet / purple
- secondary accents: indigo, blue-violet, cyan only as a small supporting highlight
- product-first hero: chat interface visible in the first viewport
- strong "one chat → useful action" story: ask, check, recommend, generate timetable
- interface mockups that look like BYTAN product screens, not abstract illustrations
- concise copy and compact product cards

Do not copy another site's exact layout, assets, text, motion or component shapes. References such
as Postmine can be used for pacing and product-demo energy only.

#### Reference shopping list

When collecting visual references from the internet, look for these pieces separately:

| Need | What to search for |
|---|---|
| Hero composition | AI SaaS landing hero with chat demo, dark purple SaaS hero, product UI hero section |
| Chat surface | AI assistant chat UI, command chat interface, chat with result cards |
| Action/result cards | status cards, AI workflow cards, generated result cards |
| Timetable preview | weekly schedule UI, calendar grid dashboard, university timetable design |
| Course cards | course catalog card UI, LMS course card, student portal catalog card |
| Conflict state | warning panel UI, schedule conflict card, prerequisite locked state |
| Workflow section | how it works SaaS section, four-step product workflow |
| Team/project section | compact team section SaaS, university project team block |
| Final CTA | dark SaaS call to action, purple gradient CTA section |

#### Landing components to design

The landing page should be built from these reusable pieces:

| Component | Purpose |
|---|---|
| `LandingNav` | logo, short links, primary CTA |
| `HeroChatDemo` | first-screen chat where a student asks for registration help |
| `PromptInputBar` | input-style CTA: "Ask BYTAN to build my schedule" |
| `AssistantMessage` | grounded assistant response with linked UI results |
| `ActionStatusCard` | generated, checked, warning, locked, available states |
| `CoursePreviewCard` | course code, title, teacher, section, ECTS, quota, status |
| `TimetablePreview` | weekly schedule with lectures, practices and conflict highlights |
| `FeatureGrid` | recommendation, eligibility, conflict detection, timetable generation |
| `WorkflowSteps` | ask → analyze catalog → check rules → produce schedule |
| `ScenarioBlock` | realistic example using CSS 216 and schedule constraints |
| `TeamStrip` | BYTAN roles and names |
| `FinalCTA` | closing action to try the assistant |

#### Landing palette

The landing page uses the same tokens as the rest of the app — violet primary on a dark base is
already what `--color-primary` and `--color-bg` are in dark mode. There is no separate landing
palette, and the earlier exploratory table of one-off hexes was dropped on 2026-09-22.

## Product surfaces

Restrained and functional. The priorities at the top of this file are the whole argument: a student
here is under deadline pressure, comparing options and hitting walls.

Avoid: random gradients, glassmorphism, arbitrary accent colours, hero sections, a card around every
paragraph, inconsistent radii, decorative animation, and emoji as UI iconography. If a product
screen would look at home on a startup landing page, it is wrong.

Three of those deserve their reason stated, because "it looks nicer" will keep coming back:

- **Decoration costs trust.** BYTAN issues verdicts a student acts on — *not eligible*, *these two
  conflict*. Administrative tools earn belief by looking plain and consistent. Surface craft on a
  tool that outputs verdicts reads as a demo rather than a system.
- **Ornament competes with the one signal that must never be missed.** Priority 3 is conflict
  visibility. If everything is moving and glowing, nothing reads as urgent.
- **Density is the feature.** Priority 2 is comparison. Whitespace that would be generous on a
  landing page costs a student a row of the timetable they were trying to compare.

The nested (bezel) surface, the display face and `--animate-rise` are public-surface tools. They do
not appear on a product screen.

Two named exceptions, both owner decisions under BYTAN-87. Neither is a precedent for a third.

- **The brand wordmark.** The "BYTAN" beside the mark in a brand lockup — the assistant's history
  rail and phone header, and the auth panel — is set in the display face (`.brand-wordmark` in
  `index.css`: Fraunces 18px regular, `0.14em`). It is the logo's wordmark, not a label, and it has
  to be the same drawing as the boot intro's wordmark that lands on it.
- **The boot intro** (`frontend/src/features/boot-intro/`). When the site is opened, the logo
  draws itself on a dark plate over the app and then flies into that lockup while the screen's
  regions stagger in. See "The boot intro" under Motion for what it is allowed to break.

## Tokens

Defined once as CSS custom properties in `frontend/src/index.css` and consumed through Tailwind's
theme. Never hard-code a hex value in a component.

### Colour

Semantic names only — `--color-danger`, not `--color-red`. Light and dark are the same token names
with different values; a component never branches on theme.

| Token | Role |
|---|---|
| `--color-bg`, `--color-surface`, `--color-surface-muted` | page, card, subdued panel |
| `--color-border`, `--color-border-strong` | hairlines, emphasised dividers |
| `--color-fg`, `--color-fg-muted`, `--color-fg-subtle` | body text, secondary, tertiary |
| `--color-primary`, `--color-primary-fg` | primary action |
| `--color-success`, `--color-success-bg` | eligible, no conflict, confirmed |
| `--color-warning`, `--color-warning-bg` | near a limit, low seats, soft preference missed |
| `--color-danger`, `--color-danger-bg` | conflict, locked, over the credit limit |
| `--color-info`, `--color-info-bg` | explanations, assistant messages |
| `--color-accent`, `--color-accent-fg` | supporting highlight and fills — **never text** |
| `--color-chart-1` … `--color-chart-5` | chart series, in order |

Contrast: body text ≥ 4.5:1 against its background, large text and UI borders ≥ 3:1. Check the
muted foregrounds — they are where this usually breaks.

#### Where the values come from

The team agreed the palette on **2026-09-22**: **Catppuccin Latte** in light, a custom violet
theme in dark. It arrived in shadcn naming, so it is mapped onto BYTAN's semantic tokens rather
than added beside them — one scheme, not two:

| Source token | BYTAN token |
|---|---|
| `--background` / `--card`, `--popover` / `--sidebar`, `--muted` | `--color-bg` / `--color-surface` / `--color-surface-muted` |
| `--input` / `--border` | `--color-border` / `--color-border-strong` |
| `--foreground` / `--muted-foreground` | `--color-fg` / `--color-fg-muted`, `--color-fg-subtle` |
| `--primary`, `--ring` | `--color-primary` (the focus ring is the primary colour) |
| `--accent` | `--color-accent` |
| `--destructive` | `--color-danger` |
| `--secondary` | no token — use `--color-surface-muted` |

Four values are **derived**, because the source palette does not carry them, and each one is
commented as such in `index.css`:

- light `success` `#2f7d20` and `warning` `#8a5300` — the palette's `#40a02b` and `#df8e1d` are
  3.3:1 and 2.6:1 on white, below the body-text floor. The pure hues stay as `--color-chart-3` and
  in fills;
- light `--color-fg-muted` / `--color-fg-subtle` — the palette has one muted foreground
  (`#6c6f85`, 4.37:1 on `--color-bg`), and the UI needs two tones that both pass;
- the whole dark `success` / `warning` / `info` set, and `--color-border-strong` / `--color-fg-subtle`
  in dark;
- `--color-accent` `#04a5e5` is 2.8:1 on white: **fills and charts only, never text and never an
  icon that carries meaning on its own.**

#### Fonts

Decided **2026-09-22**, replacing the earlier "not switched yet". The palette named Montserrat and
Fira Code; neither was adopted.

| Token | Value | Where |
|---|---|---|
| `--font-sans` | system UI stack (unchanged) | everything: body, labels, inputs, tables, buttons |
| `--font-display` | **Fraunces**, falling back to the system serif | public-surface display type, page headings, and the "BYTAN" wordmark in a brand lockup (`.brand-wordmark`) |

Fraunces is **self-hosted**, not loaded from a CDN: `frontend/public/fonts/fraunces-latin-var.woff2`,
67 KB, latin subset, variable on `opsz` + `wght` 400–700, preloaded from `index.html`. Self-host
settles the open question in favour of no third-party request on first paint. The cost is bounded
because the face is headings-only — `font-display: swap` reflows a title, never a form control.

The subset is latin. Cyrillic falls back to the system serif; deliverables and UI copy are English
(CLAUDE.md §10), so nothing in the product needs it.

Never set `--font-display` on a label, an input, body copy, or tabular data — on either surface.

### Type

Two families: the system UI stack for everything, and `--font-display` for headings (see Fonts
above). Scale, in `rem`:

| Token | Size / line-height | Use |
|---|---|---|
| `--text-xs` | 0.75 / 1rem | table meta, timestamps |
| `--text-sm` | 0.875 / 1.25rem | secondary text, form help |
| `--text-base` | 1 / 1.5rem | body |
| `--text-lg` | 1.125 / 1.75rem | section heading |
| `--text-xl` | 1.25 / 1.75rem | page heading |
| `--text-2xl` | 1.5 / 2rem | the one title on a page |

Weights: 400 body, 500 emphasis, 600 headings. Never below 400. Never centre a paragraph.

A `--font-display` heading sets its own weight at 400 — the face carries the emphasis in its
letterforms, so 600 on top of it reads as shouting.

### Space and shape

4px base unit; use `1,2,3,4,6,8,12,16` steps only. Radii: `--radius-sm` 4px (badges),
`--radius-md` 8px (inputs, buttons, cards, dialogs), `--radius-lg` 16px (the outer shell of a
nested surface only), `--radius-full` for avatars and pills — nothing else.
Shadows: still exactly two, `--shadow-sm` for raised surfaces and `--shadow-md` for overlays.

**Nested (bezel) surfaces.** A container may sit inside a shell one step larger: shell on
`--color-surface-muted` at `--radius-lg` with `p-1.5`, core on `--color-surface` at
`calc(var(--radius-lg) - 0.375rem)`. Subtracting the shell's own padding is what keeps the two
curves concentric — an eyeballed inner radius is visible and is a review finding. A public-surface
treatment: used by the auth card, not a default for every card, and not used behind auth.

## Components

shadcn/ui-style: components are copied into `frontend/src/components/ui/` and owned by us, not
imported from a package. Before adding one, check that directory — the usual cause of an
inconsistent UI is a second button.

| Layer | Directory | Rule |
|---|---|---|
| Primitives | `src/components/ui/` | no domain knowledge, no data fetching |
| Shared composites | `src/components/` | BYTAN-specific but feature-agnostic (`CourseBadge`, `ConflictMarker`) |
| Feature components | `src/features/<feature>/` | may fetch, own feature state |
| Pages | `src/pages/` | routing and layout, thin |

## Every feature ships eight states

A screen is not done until all eight are specified, and the ones that can occur are implemented.
The product designer names them in the spec; the reviewer checks them.

| State | Requirement |
|---|---|
| **Default** | the normal case |
| **Loading** | skeletons matching the real layout — no spinner-on-blank, no layout shift on arrival |
| **Empty** | says why it is empty and what to do next; never a bare "No data" |
| **Error** | what failed, whether it is retryable, and a retry control; never a raw exception |
| **Disabled** | says *why* it is disabled, in text next to the control, not only as a tooltip |
| **Validation** | inline, next to the field, on blur or submit — not only at the top |
| **Mobile** | ≥ 360px wide, tables become stacked rows, 44px touch targets |
| **Desktop** | uses the width for comparison instead of stretching one column |

## Domain-specific rules

These are what makes this a BYTAN design system rather than a generic one.

### Conflicts are never colour alone

A timetable clash, a locked course or an over-limit selection must carry **an icon, a text label
and a colour** — WCAG 1.4.1, and also just true for a student glancing at a phone in sunlight. A
red cell with no words is not a conflict indicator.

Conflicting slots additionally get a distinct border treatment so the pair is identifiable in a
grid without reading each cell.

### Every recommendation shows its reasons

A recommended course renders the signals that produced its rank (mandatory this semester, unlocks
3 courses, fits your remaining 6 credits), from the same structured `reasons` the API returned.
Never render a bare score. Never write an explanation in the frontend that the backend did not
send — two explanation paths will disagree eventually, and the wrong one will be on screen at the
defence.

### Every locked course names what is missing

"Locked" alone is the portal's behaviour and the reason BYTAN exists. Show the missing
prerequisite by code and title, and link to it.

### Assistant answers are visibly grounded

Assistant messages that contain course, section or eligibility facts show what they came from —
the same course cards and timetable components the rest of the app uses, not prose repeating
numbers. When a tool returned `insufficient_data`, the assistant says it does not have the data;
that message renders as an ordinary informational state, not an error.

Never render assistant text as raw HTML.

## Accessibility floor

- Every interactive element is reachable and operable by keyboard, in visual order.
- Visible focus ring on everything focusable — never `outline: none` without a replacement.
- Real semantics: `<button>` for actions, `<a>` for navigation, `<table>` for tabular data,
  one `<h1>` per page and no skipped heading levels.
- Every input has a `<label>`; errors are tied to the field with `aria-describedby`.
- Async results announce themselves through a live region.
- Respect `prefers-reduced-motion`.
- Timetable grids are readable as a list, not only as a 2-D layout.

## Motion

Motion is split by surface, like everything else. The shared rules come last and are not optional
on either side.

### Product surfaces — motion communicates

Motion is a signal, not a finish. It earns its place only by telling the student something:

| Token | What it communicates |
|---|---|
| `--animate-ask` (280ms) | the assistant just asked something; the card arrives above the composer |
| `--animate-land` (260ms) | an answer became a section; it lands in the timetable, 45ms apart in the order chosen |
| `--animate-pop` (140ms) | a choice registered; the check mark confirms the press |
| `--animate-drawer` (240ms) | history came in from the left edge it is anchored to |
| `--animate-veil` (200ms) | the backdrop behind that drawer |

Still unclaimed, and the next ones to add rather than invent a one-off: loading, conflict
appearing (this one may be the most emphatic of all), drag and reorder.

150–200ms for hover and focus, 200ms for enter/exit. Nothing over 300ms, nothing loops, nothing
blocks input. If you cannot name what a movement tells the student, delete it. The one exception is
the boot intro, below.

Movement is scarce here on purpose. Priority 3 is conflict visibility; if everything moves,
movement stops meaning anything, and the one animation that should have stopped a student in their
tracks reads as more of the same.

### Public surfaces — motion may decorate

Staggered entrances, scroll-triggered reveals, parallax, hover choreography and ambient loops are
all fair game, and longer durations belong here: 600–900ms for an entrance reads as composure,
where the same timing behind auth would read as lag. `--animate-rise` (700ms) is the house
entrance, and `--animate-drift` (22s) is the ambient layer — the auth panel's glow breathing, so
the surface is not dead between interactions.

Two limits, neither of them stylistic:

- **Nothing delays interaction.** Content is present and interactive from the first frame; motion
  runs over it, never in front of it. A form the student cannot type into for 700ms is a bug. The
  one exception is the boot intro, below.
- **Nothing loops in the reader's line of sight.** Ambient motion belongs in a background or a
  decorative element, not next to copy someone is trying to read.

### Both surfaces

- **One curve:** `--ease-fluid` (`cubic-bezier(0.32, 0.72, 0, 1)`) — heavy at the start, long
  settle, so motion reads as mass rather than as a default. `linear` and `ease-in-out` are not used
  for movement. The single exception is `--ease-back`, which overshoots: light elements only — a
  check mark, a badge — and only under 150ms. Never on a panel, a card, or anything carrying text.
- **Animation lives in a token, not in a component.** Every `@keyframes` is declared once in
  `index.css` and consumed as `animate-*`. A bespoke keyframe in a component is a review finding,
  for the same reason a hex value is.
- **`transform` and `opacity` only.** Animating `width`, `height`, `top` or `left` triggers layout
  on every frame and is a review finding.
- **`backdrop-blur` only on fixed or sticky elements.** Never on a scrolling container — it repaints
  the whole area every frame and is the single most reliable way to make a phone stutter.
- **Texture overlays are `pointer-events: none` and attached to a non-scrolling parent.**
- **`prefers-reduced-motion` is honoured globally.** The block at the bottom of `index.css`
  neutralises every animation and transition in the app, decorative or not. Nothing opts out, and a
  screen must be fully usable with motion off — that is the real test of whether a movement was
  carrying information or decorating.

  A component may read the preference itself *only to withhold motion the global block would
  otherwise have to flatten* — never to grant it. The test is that the extra check is subtractive:
  deleting it must leave a screen that still honours the preference, only less tidily. Today that
  is `src/lib/theme.ts`, which skips starting a view transition, and the assistant's pane swap,
  which withholds a class it turns on from JavaScript. What the carve-out never covers is the
  motion itself: the animation stays a token and a class, never a keyframe re-implemented in
  JavaScript.

### The boot intro — the one exception

Owner decision under BYTAN-87, from the design's `Boot Intro Spec.md`. It plays once per page load,
on whichever surface the visitor lands on, never on a route change and never on `/demo`. It breaks
three rules above on purpose, and nothing else may cite it:

- **It is longer than 300ms.** First visit of a session (`full`): the logo draws for 2175ms — the
  design's 1450ms played 1.5× slower, `FULL_SCALE` in `engine.ts` — then an 840ms flight into the
  lockup while the regions stagger, about 3.3s in all. A refresh in the same session (`fast`):
  about 1s, flight included. `prefers-reduced-motion` (`reduced`): a 400ms fade, nothing moves.
- **It holds a loop while the app loads.** If the session check or the screen's first request is
  still in flight at the handoff time, the finished logo stays and its glow breathes on a 2.6s
  cycle until they settle. Nothing replays. After 8s it stops waiting.
- **It blocks pointer input until the handoff.** The overlay covers the screen and takes clicks
  until the flight starts; from then on they pass through. This includes `/login`.

What it still obeys: `transform` and `opacity` only, driven from one `requestAnimationFrame` loop
with no keyframes; `aria-hidden`; colours from the theme-stable `--color-intro-*` tokens, so the
plate is the same dark in both themes; and the flight uses `--ease-fluid`.

A screen opts in with data attributes, and without them the overlay simply fades: the lockup as
`data-bi="tMark"` (a `BrandMark`) and `data-bi="tWord"` (`.brand-wordmark`), and each region that
should build up as `data-bi-layer="<order>"` with `data-bi-dx` / `data-bi-dy`. A lockup never sits
inside a region, a region never sits inside another, and a region is never an element that carries
its own CSS animation — the animation would outrank the intro.

## Before implementing a substantial screen

The `bytan-product-designer` agent produces, and the Jira issue carries:

1. user goal (one sentence, from the student's side)
2. primary action (exactly one per screen)
3. information hierarchy (what is read first, second, third)
4. the eight states above
5. mobile behaviour
6. desktop behaviour
7. component mapping — existing components first, new ones justified
8. accessibility notes specific to this screen

Frontend implementation starts after that exists, not before.
