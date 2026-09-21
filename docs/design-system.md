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

## What BYTAN does not look like

Avoid: random gradients, glassmorphism, arbitrary accent colours, marketing hero sections inside
application flows, a card around every paragraph, inconsistent radii, decorative animation that
delays a task, and emoji as UI iconography. If a screen would look at home on a startup landing
page, it is wrong for this product.

## Public landing direction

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

### Reference shopping list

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

### Landing components to design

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

### Landing palette draft

These are draft tokens for exploration, not final implementation values:

| Role | Draft colour |
|---|---|
| Background | `#090812` |
| Surface | `#121026` |
| Surface raised | `#1A1634` |
| Primary violet | `#8B5CF6` |
| Primary strong | `#A855F7` |
| Accent indigo | `#6366F1` |
| Accent cyan | `#22D3EE` |
| Text | `#F8FAFC` |
| Muted text | `#A7A3B8` |
| Border | `#2D254D` |
| Success | `#22C55E` |
| Warning | `#F59E0B` |
| Danger | `#EF4444` |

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

Contrast: body text ≥ 4.5:1 against its background, large text and UI borders ≥ 3:1. Check the
muted foregrounds — they are where this usually breaks.

### Type

One family (system UI stack). Scale, in `rem`:

| Token | Size / line-height | Use |
|---|---|---|
| `--text-xs` | 0.75 / 1rem | table meta, timestamps |
| `--text-sm` | 0.875 / 1.25rem | secondary text, form help |
| `--text-base` | 1 / 1.5rem | body |
| `--text-lg` | 1.125 / 1.75rem | section heading |
| `--text-xl` | 1.25 / 1.75rem | page heading |
| `--text-2xl` | 1.5 / 2rem | the one title on a page |

Weights: 400 body, 500 emphasis, 600 headings. Never below 400. Never centre a paragraph.

### Space and shape

4px base unit; use `1,2,3,4,6,8,12,16` steps only. Radii: `--radius-sm` 4px (inputs, badges),
`--radius-md` 8px (cards, dialogs), `--radius-full` for avatars and pills — nothing else.
Shadows: exactly two, `--shadow-sm` for raised surfaces and `--shadow-md` for overlays.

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

Transitions exist to explain a change of state, not to decorate. 150ms for hover and focus, 200ms
for enter/exit, ease-out. Nothing blocks input. Nothing loops. No animation over 300ms.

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
