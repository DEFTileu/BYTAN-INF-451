# Offline Sprint 3 demo procedure

This is a prepared script. No demo attendance or outcome is asserted.
Use the final reviewed implementation checkout containing stories #9–12. A clean checkout of
this deliverable branch alone may not contain the remaining unmerged implementation PRs.

## Setup

Follow the repository README: Python ≥3.9 and Node ≥20, `make setup`, then run `make backend`
and `make frontend` in two terminals. Open `http://localhost:5173/courses`. The committed
`fixtures/synthetic/` dataset keeps this procedure independent of SDU credentials and live portal
access. If dependencies are already installed, reuse the checked setup.

Record the checked commit, fixture revision, tester and date before running the script.

## Demonstration

1. Open the catalog and inspect the server eligibility labels. With fixture `student-0001`,
   INF271 has its prerequisite INF251 passed. INF451 requires INF351, which is absent from
   the completed transcript. Check the current server verdict instead of computing a UI rule.
2. Inspect INF451's locked explanation. It must identify INF351. Demonstrate the expanded
   missing-prerequisite details when the story #11 implementation is available.
3. Inspect INF361 without selecting its co-requisite MAT271, then inspect the supported
   selection-aware behavior with MAT271 if exposed by the final interface. Explain that
   co-requisites can be satisfied in the same semester. Do not promise a UI interaction that
   the reviewed implementation does not expose.
4. Build a tentative selection in the catalog. The fixture student's stored credit limit is
   21 (`fixtures/synthetic/students.json`). Compare the server total to that limit, add known
   courses until the total exceeds it and verify the warning. Selection can include a locked
   course for planning, but it does not submit registration.
5. Remove courses until the total is at or below the limit. Equality must not warn. Clear the
   selection and verify the empty state. Search while courses are selected and confirm the
   selection remains visible and removable.
6. Use the automated API/UI tests and workbook failure cases to demonstrate unknown codes,
   duplicate selections, unavailable requests and retry. Record manual checks only if they
   were actually run. An incomplete total must not appear safe.
7. Show graph validation tests for a requires cycle, unknown reference, reciprocal
   co-requisites and failed import rollback. This story is a data capability, so test evidence
   is its demonstration rather than an invented administration screen.

## Record after the demo

TODO(team): tester/date/commit, scenarios executed, actual observations, failures, accessibility
checks, audience, Product Owner decision and follow-up issue references. Copy actual results to
the appropriate workbook QA execution fields. Preserve any failure and its recovery steps.
