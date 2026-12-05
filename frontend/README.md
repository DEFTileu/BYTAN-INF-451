# BYTAN frontend

For the current `server/` API integration, local commands, and Vercel production deployment (`bytan.javazhan.tech`), see [`HANDOFF.md`](../HANDOFF.md).

React 19 + TypeScript + Vite. Conventions:
[`.claude/skills/react-frontend/SKILL.md`](../.claude/skills/react-frontend/SKILL.md) and
[`docs/design-system.md`](../docs/design-system.md).

```bash
npm ci
npm run dev        # http://localhost:5173, proxying /api to http://localhost:8000
npm run lint && npm run typecheck && npm test -- --run && npm run build
```

From the repository root: `make setup-frontend`, `make frontend`, `make frontend-check`.

## Layout

```text
src/
  api/
    generated/   generated from backend/openapi.json — NEVER hand-edit
    client.ts    the one hand-written API file: base URL, error unwrapping
  components/
    ui/          primitives — no domain knowledge, no fetching
    …            shared BYTAN composites (ReasonList, EligibilityBadge)
  features/…/    feature components, hooks and queries; may fetch
  pages/         route components — layout and composition, thin
  routes/        the route table
  lib/           pure helpers. No React, no fetching.
```

## The API client

Generated from the backend's OpenAPI schema. Regenerate after any backend contract change, in the
same pull request:

```bash
npm run api:generate     # reads ../backend/openapi.json
```

or `make api` from the root, which exports the schema first. Never edit `src/api/generated/` — if
it is wrong, the Pydantic schema is wrong. Details: [`docs/api-contract.md`](../docs/api-contract.md).

## Two things this codebase will not do

**No domain logic.** Eligibility, conflicts, credit limits and recommendation ranks come from the
API, together with the reasons that produced them. If you find yourself comparing two time slots in
TypeScript, that belongs in `backend/app/domain/timetable/` — two implementations of one rule
disagree eventually, and the wrong one is the one the student sees.

**No invented explanations.** `ReasonList` renders the messages the API sent, verbatim. A locked
course names its missing prerequisite because the backend named it.

## The reference screen

`src/features/courses/` and `src/pages/CoursesPage.tsx` are the worked example of the conventions,
not a delivered story: the eight UI states, a URL-backed filter, query keys, the error envelope,
and status carried by icon + text rather than colour. Copy the shape when you build a real screen
against its Jira issue.
