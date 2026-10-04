# Registration foundation without a model

BYTAN-32's preparatory increment exposes deterministic registration tools over the same
student and catalog used by the normal API. No model is required. Conversational Q&A and the
prototype chat's live-data integration remain separate work; this increment does not complete
those parts of the story.

## Data flow

The authenticated account selects the repository: local and anonymous demo requests read
synthetic fixtures; SDU accounts read their own SDU Platform data through their stored OAuth
token. An expired or disabled SDU source fails explicitly and never falls back to fixtures.
`StudentResolver` binds the profile, eligibility, recommendations and tool context to that
account. A tool argument cannot select a different student.

The context contains normalized course-code sets, program/year, study plan, preferences,
offered courses and missing-data notices. It contains no student ID, name, email, credential,
raw payload or individual transcript grades. The live adapter preserves passed-course evidence
even when that transcript row has no credit value. In-progress (`IP`) attempts are not retakes.

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/registration/context` | Current student's normalized context and named data gaps |
| `GET /api/v1/registration/tools` | Tool descriptions and actual JSON schemas for inputs and successful outputs |
| `POST /api/v1/registration/tools` | Validated deterministic call; no model and no registration write |

Example against the offline fixture backend:

```bash
curl http://localhost:8000/api/v1/registration/context
curl -H 'Content-Type: application/json' \
  -d '{"name":"check_eligibility","arguments":{"course_code":"INF451"}}' \
  http://localhost:8000/api/v1/registration/tools
curl -H 'Content-Type: application/json' \
  -d '{"name":"build_timetable","arguments":{"course_codes":["INF351","INF372"],"required_free_days":["saturday"]}}' \
  http://localhost:8000/api/v1/registration/tools
```

For a signed-in browser, the same requests carry its normal session cookie. Never place a
student identifier or credential in tool arguments.

Tools: `get_student_context`, `get_available_courses`, `get_course_details`,
`get_prerequisites`, `check_eligibility`, `check_selection`, `explain_locked_course`,
`get_recommendation_candidates`, `recommend_courses`, `detect_conflicts`,
`build_timetable`, `update_preferences`.

Every tool returns `ok`, `validation_error`, `insufficient_data` or `system_error`.
Only `ok` carries data. Malformed arguments are rejected before execution; duplicate
course/section selections are invalid. Course codes are normalized before lookup. Saved
account preferences feed timetable construction; explicitly supplied fields override them.
Explicit null clears a saved time preference. `update_preferences` validates a conversation
state delta; the standalone tool endpoint does not persist it. Persistent preference editing
continues through `PUT /api/v1/account/preferences`.

## What is known, and what is missing

The current SDU Platform course payload contains no prerequisite graph and no semester credit
limit. The live adapter marks both unknown. Missing rules must never become empty rules;
unknown `credit_limit=null` must never become a confirmed unlimited budget.

Eligibility has an additive `complete` field. A known rejection, such as already passed, can
still be returned with `complete=true`; when missing academic evidence prevents confirmation,
`complete=false` and `data_unavailable` reasons identify the gaps. The UI shows **Needs data**.
The tools return `insufficient_data` rather than claiming a verdict or ranking eligible courses
from those missing policies. Academic approval for live SDU still needs an authoritative
prerequisite/credit-policy source; this implementation does not invent one.

Timetable construction and conflict checks can work independently of academic approval, using
actual section data. Sections with unknown times do not establish a conflict-free schedule.
The solver never reports a partial schedule as success when any requested course is unavailable.
A timetable is a time plan, not permission to register.

## Algorithm behavior and compatibility

- Default recommendations now use offered candidate courses, including co-requisites takeable
  together within the remaining credit budget, rather than ranking future courses with no sections.
  Required co-requisite chains are evaluated as a bundle; a denied prerequisite course cannot
  certify its dependent course. Explicit candidate lists remain
  available for forward planning; `include_ineligible` retains the goals/locked-course view.
- Selection validation accumulates credits in submitted order. A rejected co-requisite cannot
  enable another course. It validates the proposed selection conservatively; it does not optimize
  a replacement selection or a co-requisite bundle against the credit budget.
- Required free days are hard constraints; preferred free days only rank feasible schedules.
- Building fails the full request if any requested course lacks usable sections. Known overlaps
  return the responsible section pair. Unknown meeting times return missing-data results.
- `CourseDetailRead.requires/corequires` can now be null when the graph is unknown, with
  `prerequisites_known=false`. Clients must consult that flag instead of interpreting null as
  no requirements. Profile/studies responses add `credit_limit_known`; eligibility adds `complete`.

These behavior corrections and nullable course-detail fields are compatibility changes.
OpenAPI and the generated TypeScript client are regenerated together. No schema persistence
change or database migration is needed.

## Verification and next integration

Regression coverage exercises missing academic inputs, preserved transcript evidence, candidate
ranking, co-requisite cascades, complete schedules, unknown meeting times, malformed arguments,
identity overrides, account context, saved preferences, privacy and offline scripted evals.
Run `make backend-check`, `make frontend-check`, `make evals` and `make api`.

Before enabling a real model, supply the missing academic policies, connect the chat UI to these
server results, and implement the provider adapter, conversation persistence and live-model evals.
The provider factory remains fake-only. BYTAN never submits registration to the SDU portal.
