# Registration foundation without a model

BYTAN-32's preparatory increment exposes deterministic registration tools over the same
student and catalog used by the normal API. No model is required. The existing registration
chat and sidebar remain in place. Its prototype question cards are hidden by default but retained
in the frontend code for future agent integration. Conversational Q&A remains separate work.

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

The current SDU Platform course payload contains no prerequisite graph. Missing prerequisite
rules must never become empty rules. BYTAN does not enforce semester credit limits: supplied
limits and their availability are profile metadata and never block a selection, draft
or recommendation. The one budget-shaped input is the optional REST parameter
`remaining_credits` of `GET /api/v1/recommendations`, described below.

The one place a limit is read is the catalog's tentative selection (BYTAN-23). `POST
/api/v1/eligibility/check` returns an advisory `credit_summary`: the credits of the distinct known
selected courses against the student's limit, a warning when the total exceeds it, and
`limit_known=false` with a `data_unavailable` reason when no limit is known. It is never a
verdict: it does not change any course's eligibility, does not block a selection, and is not
returned to model tools or drafts. An unknown limit is never treated as zero or
unlimited.

Eligibility has an additive `complete` field. A known rejection, such as already passed, can
still be returned with `complete=true`; when missing academic evidence prevents confirmation,
`complete=false` and `data_unavailable` reasons identify the gaps. Consumers must show **Needs data**.
The tools return `insufficient_data` rather than claiming a verdict or ranking eligible courses
from those missing policies. Academic approval for live SDU still needs an authoritative
prerequisite-policy source; this implementation does not invent one.

Timetable construction and conflict checks can work independently of academic approval, using
actual section data. Sections with unknown times do not establish a conflict-free schedule.
The solver never reports a partial schedule as success when any requested course is unavailable.
A timetable is a time plan, not permission to register.

## Algorithm behavior and compatibility

- Default recommendations now use offered candidate courses, including co-requisites takeable
  together, rather than ranking future courses with no sections.
  Required co-requisite chains are evaluated as a bundle; a denied prerequisite course cannot
  certify its dependent course. Explicit candidate lists remain
  available for forward planning; `include_ineligible` retains the goals/locked-course view.
- Selection validation checks prerequisites, completed courses and co-requisite eligibility.
  A rejected co-requisite cannot enable another course. There is no credit accumulation
  or credit-budget filter.
- Recommendations (`GET /api/v1/recommendations`): an optional integer `remaining_credits >= 0`
  switches on the advisory `fits_credit_budget` signal (weight 4.0, earned when the course's
  credits do not exceed the remaining credits). It reorders and never removes a course; without
  it the signal is silent and the response says `credit_budget.applied=false`. A study-plan
  course is always ranked above every course outside the plan (sort key, not a weight); inside
  each group the order is score, then course code. The response carries `complete` and
  `missing_data` (same vocabulary as the registration context), so an empty list caused by
  unknown prerequisite rules is reported as `complete=false` with a `prerequisites` gap.
- Required free days are hard constraints; preferred free days only rank feasible schedules.
- Building fails the full request if any requested course lacks usable sections. Known overlaps
  can return a proven blocking section pair. The REST builder excludes sections with unknown
  meeting times; a course with no usable option is unavailable. The timetable tool reports
  missing schedule data when any offered section of the selected courses lacks meeting times.
- Timetable search encodes exact meeting intervals into occupancy bitsets, visits the groups
  with the fewest options first, and retains only the requested best variants. An optimistic
  preference-score bound prunes branches that cannot improve the result; existing preference
  weights and lexical tie ordering are preserved. Compactness remains an optimistic bound until
  the complete timetable is scored, because later classes can fill a gap.
- The search permits at most 200,000 attempted section extensions, including partial selections.
  `combinations_examined` now counts those extensions (its previous leaf/rejection count is not
  directly comparable). This is a deterministic work bound, not a wall-clock guarantee; catalog
  preprocessing and blocking-pair explanations are additional work.
- `search_complete=true` means the best variants or infeasibility were established for the
  usable section data. With `search_limit_reached=true`, returned schedules are still valid, but
  their ranking may improve with further search. An empty interrupted result does not establish
  that no timetable exists. Both fields are exposed through REST and the typed timetable tool.
- `CourseDetailRead.requires/corequires` can now be null when the graph is unknown, with
  `prerequisites_known=false`. Clients must consult that flag instead of interpreting null as
  no requirements. Eligibility exposes `complete`. Legacy profile/studies credit metadata remains
  deprecated for compatibility. Registration context and draft validation no longer expose credit
  policy fields. The REST recommendation parameter `remaining_credits` is an advisory ranking
  input again (see above); it is not part of the model tools.

These behavior corrections, the search-counter semantics and nullable course-detail fields are compatibility changes.
OpenAPI and the generated TypeScript client are regenerated together. No schema persistence
change or database migration is needed.

## Verification and next integration

The existing chat, sidebar, composer and schedule canvas remain the frontend. The scripted
`QuestionCard` UI is hidden unless `VITE_ENABLE_MOCK_QUESTION_TOOL=true` is set for prototype
development; its implementation remains available. The current schedule still uses prototype
sections and the composer only echoes the student's message. The new registration APIs are ready
for a later grounded chat integration, but this frontend does not call them yet. A local account
without linked academic records still uses a synthetic student in the backend.

Regression coverage exercises missing academic inputs, preserved transcript evidence, candidate
ranking, co-requisite cascades, complete schedules, unknown meeting times, malformed arguments,
identity overrides, account context, saved preferences, privacy and offline scripted evals.
Run `make backend-check`, `make frontend-check`, `make evals` and `make api`.

The timetable search is checked against exhaustive enumeration on small catalogs, including
all preference signals, ties, multiple meetings, back-to-back and subminute intervals, and
budget exhaustion. Reproduce the synthetic performance comparison from `backend/`:

```bash
.venv/bin/python -m app.scripts.benchmark_timetable --baseline b870d70
```

The script asserts identical top-five results and completion of the new search before reporting timings.
One local run with allocation tracing enabled measured:

| Synthetic case | Previous solver | Bounded solver | Peak traced allocations, previous → bounded |
| --- | --- | --- | --- |
| 6 courses × 6 choices; 46,656 feasible combinations | 1.10 s | 0.0006 s | 29.416 → 0.013 MiB |
| 5 courses × lecture/practice × 3 choices; conflicts and preferences | 0.60 s | 0.0102 s | 11.388 → 0.029 MiB |

These are reproducible test cases, not latency guarantees for arbitrary catalogs or SDU network
requests. Difficult searches may still reach the work limit. The benchmark has no CI timing
threshold and uses only synthetic data.

The deterministic APIs have backend and offline eval coverage. Frontend tests verify that the
original chat shell remains available while the mock question UI is hidden. Live SDU browser QA
was not run; adapter and session behavior use mocked upstream tests.

Before enabling a real model, supply the missing academic policies and implement the provider
adapter, grounded chat rendering, conversation persistence and live-model evals.
The provider factory remains fake-only. BYTAN never submits registration to the SDU portal.
