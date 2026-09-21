---
name: design-system
description: BYTAN's design language — priorities, tokens, the eight required UI states, conflict and explainability rules, accessibility floor. Use when designing or implementing any UI.
---

# Design system — BYTAN

Full reference: `docs/design-system.md`. This is the working checklist.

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

Random gradients · glassmorphism · arbitrary accent colours · marketing hero sections inside
application flows · a card around every paragraph · inconsistent radii · decorative animation that
delays a task · emoji as iconography · centred paragraphs · a second Button component.

## Before a substantial new screen

`bytan-product-designer` writes the spec first: user goal, the single primary action, information
hierarchy, all eight states, mobile, desktop, component mapping, accessibility notes. Implementation
starts after that exists.
