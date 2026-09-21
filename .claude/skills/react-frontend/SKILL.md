---
name: react-frontend
description: Conventions for BYTAN's React/TypeScript frontend — structure, data fetching, state, forms, styling, tests. Use for any change under frontend/.
---

# React frontend — BYTAN

Stack: React 19, TypeScript (strict), Vite, React Router, TanStack Query, Tailwind CSS,
shadcn/ui-style owned components, Lucide icons, Vitest + Testing Library.

No Redux. No global store library — server state is TanStack Query's job and UI state is local or
in context.

## Structure

```text
src/
  api/
    generated/   ← generated from the backend OpenAPI schema. NEVER hand-edit.
    client.ts    ← the one hand-written API file: base URL, auth header, error unwrapping
  components/
    ui/          ← primitives, no domain knowledge, no fetching
    …            ← shared BYTAN composites (CourseBadge, ConflictMarker)
  features/<feature>/   ← feature components, hooks and queries; may fetch
  pages/       ← route components: layout and composition, thin
  routes/      ← route table
  hooks/       ← cross-feature hooks
  lib/         ← pure helpers (formatting, time math). No React, no fetching.
  types/       ← local view models only — never a copy of a server DTO
```

Before creating anything, look in `components/ui/` and the neighbouring feature. A duplicate Button
or a second date formatter is a review finding.

## Data

- Every server read goes through TanStack Query with a stable, array-shaped key:
  `['courses', { semester }]`. Colocate the query hook with its feature.
- Types come from `src/api/generated/`. Never re-declare a server DTO; never invent a field.
- Mutations invalidate the keys they affect — never refetch by reloading the page.
- `staleTime` is a deliberate choice per query. The catalog is stable within a session; the
  registration cart is not.
- Never call `fetch` directly in a component.

## State

In order of preference: derive it, `useState`, feature context, URL search params. Anything a user
would expect to survive a refresh or a shared link — filters, the selected semester, an open
course — belongs in the URL.

Never mirror server data into local state; read it from the query.

## Domain logic

There is none in the frontend. Eligibility, conflicts, credit limits and recommendation scores come
from the API together with their reasons. If you find yourself comparing two time slots in
TypeScript, stop — that is `backend/app/domain/timetable/`, and the two implementations will
disagree.

Formatting a returned time for display is presentation. Deciding whether two times overlap is not.

## Styling

Tailwind utilities against the tokens in `src/index.css`. Never a hex value in a component, never
an arbitrary value (`w-[437px]`) without a comment explaining it. Follow `docs/design-system.md`
for tokens, spacing, radii and the accessibility floor.

Conditional classes through the `cn()` helper, not string concatenation.

## Components

- Function components, named exports, one component per file.
- Props are explicit: no `...rest` spread onto a DOM node unless the component *is* a primitive
  wrapper.
- No `any`. No non-null assertion (`!`) to silence a type — handle the absent case.
- Keep a component under ~150 lines; past that, extract the feature hook.
- `useEffect` is for synchronising with something outside React. Fetching, deriving and
  transforming are not that.

## The eight states

Every screen handles: default, loading, empty, error, disabled, validation, mobile, desktop.
Loading is a skeleton matching the final layout, not a spinner on a blank page. Empty says why and
what to do next. Error says what failed and offers retry. Disabled says why, in text.

## Forms

React Hook Form + a Zod schema derived from the generated types. Validate on blur and on submit,
show the message next to the field, tie it with `aria-describedby`, and disable submit only while
the request is in flight — not as a substitute for showing what is wrong.

## Tests

Vitest + Testing Library. Query by role and accessible name, not by test id, unless there is no
accessible handle. Test what the user sees: each state the change introduces, validation rules, the
main interaction path. Mock at the API boundary; never mock your own components.

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

All four must pass before the PR is marked ready. That is exactly what CI runs.
