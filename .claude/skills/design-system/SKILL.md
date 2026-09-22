---
name: design-system
description: BYTAN's design language — priorities, tokens, the eight required UI states, conflict and explainability rules, accessibility floor. Use when designing or implementing any UI.
---

# Design system — BYTAN

Full reference: `docs/design-system.md`. This is the working checklist.

## First: which surface?

Before anything else, decide which of BYTAN's two surfaces you are on. They have different rules.

| | **Public** | **Product** |
|---|---|---|
| Where | `/`, `/login`, `/register`, onboarding, marketing pages | everything behind auth |
| Design | expressive, brand-led — gradients, glow, hero sections, display type, texture, depth | restrained, dense, predictable |
| Motion | may decorate: staggered entrances, scroll reveals, parallax, ambient loops, 600–900ms | must communicate: state change, transition, feedback, loading, conflict, drag/reorder. ≤300ms |

Animation lives in an `--animate-*` token in `index.css`, never as a bespoke `@keyframes` in a
component. One curve, `--ease-fluid`; `--ease-back` only for overshoot on light elements under 150ms.

**Public = expressive marketing design. Product = functional motion and clarity.**

A screen showing the signed-in student's real course, eligibility or timetable data is a product
surface whatever its route. A landing page may mock those components up — that is still public.

The floor below applies to **both**: tokens not literals, the accessibility floor, the performance
rules, and `prefers-reduced-motion`.

## Product surfaces: the priorities

BYTAN is a decision-support tool used under deadline pressure, not a marketing site. Priorities, in
order: **clarity, decision support, conflict visibility, trust, explainability, speed,
accessibility, responsive behaviour.**

## Tokens, never literals

Colours, type sizes, spacing, radii and shadows are CSS custom properties in
`frontend/src/index.css`, consumed through Tailwind. A hex value in a component is a review finding.

Colour tokens are semantic (`--color-danger`, not `--color-red`). Spacing uses the 4px scale steps
`1,2,3,4,6,8,12,16`. Radii: `sm` 4px, `md` 8px, `full`. Two shadows, no more.

## The eight states

Not done until all eight are specified, and the ones that can occur are implemented:

default · loading · empty · error · disabled · validation · mobile · desktop

- **Loading** — skeleton matching the final layout. No spinner on a blank page, no layout shift.
- **Empty** — why it is empty and what to do next. Never a bare "No data".
- **Error** — what failed, whether retry helps, and a retry control. Never a raw exception.
- **Disabled** — *why*, in text next to the control. A tooltip is not enough.
- **Mobile** — ≥ 360px, tables become stacked rows, 44px touch targets.

## Domain rules

- **A conflict is never colour alone.** Icon + label + colour, plus a border treatment that makes
  the conflicting *pair* identifiable in a grid.
- **Every recommendation renders its reasons** — the structured signals the API returned. Never a
  bare score. Never an explanation the frontend invented.
- **Every locked course names the missing prerequisite**, by code and title.
- **Assistant answers render as grounded UI** — the same course and timetable components as
  everywhere else. `insufficient_data` is an informational state, not an error. Never render
  assistant text as raw HTML.

## Accessibility floor (WCAG 2.1 AA)

Keyboard-reachable in visual order · visible focus ring on everything focusable · real semantics
(`<button>` for actions, `<a>` for navigation, one `<h1>`, no skipped headings) · a `<label>` per
input, errors tied with `aria-describedby` · async results announced in a live region ·
`prefers-reduced-motion` respected · body text ≥ 4.5:1, borders and large text ≥ 3:1 · a timetable
grid must also be readable as a list.

## Reject

**On a product surface:** random gradients · glassmorphism · arbitrary accent colours · hero
sections · decorative animation · a card around every paragraph · inconsistent radii · emoji as
iconography · centred paragraphs.

**On any surface, public included:** a hex value in a component · a second Button component · motion
that delays interaction · an animation that opts out of `prefers-reduced-motion` · `backdrop-blur`
on a scrolling container · animating `width`/`height`/`top`/`left` · marketing copy making a claim
the product does not make.

## Before a substantial new screen

`bytan-product-designer` writes the spec first: user goal, the single primary action, information
hierarchy, all eight states, mobile, desktop, component mapping, accessibility notes. Implementation
starts after that exists.
