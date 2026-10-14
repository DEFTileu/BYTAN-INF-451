# Offline Sprint 3 demo procedure

This is a prepared script. No demo attendance or outcome is asserted. Refreshed 2026-10-14;
the steps were **not re-run** in this refresh.

**What can be shown from `main` (`caa0d5c`):** steps 1, 3 (partly), 6 and 7 — the prerequisite
graph and per-course server verdicts with their reasons. **What cannot:** the expanded locked-course
explanation (step 2) and the selection credit total (steps 4–5). Their code is only on
`story/BYTAN-21-catalog-eligibility` (PRs #25 and #26 were merged into that branch, not `main`),
and credit limits are no longer enforced on `main` since PR #79. Either demo those steps from the
story branch and say so, or leave them out and state why. Do not present them as `main` behaviour.

## Setup

Follow the repository README: Python ≥3.9 and Node ≥20, `make setup`, then run `make backend`
and `make frontend` in two terminals. Open `http://localhost:5173/courses` (the route was retired in #58 and restored in #61). Sign-in
has changed since 2026-09-27 (SDU Platform OAuth, an admin toggle and e-mail fallback; BYTAN-76,
83, 85); follow the README for the current way to reach the catalog. The committed
`fixtures/synthetic/` dataset keeps this procedure independent of SDU credentials and live portal
access. If dependencies are already installed, reuse the checked setup.

Record the checked commit, fixture revision, tester and date before running the script.

## Demonstration

1. Open the catalog and inspect the server eligibility labels. With fixture `student-0001`,
   INF271 has its prerequisite INF251 passed. INF451 requires INF351, which is absent from
   the completed transcript. Check the current server verdict instead of computing a UI rule.
2. Inspect INF451's locked explanation. On `main` the reason list from #10 must identify
   INF351. The expanded missing-prerequisite details with navigation exist only on the story
   branch (story #11, PR #26).
3. Inspect INF361 without selecting its co-requisite MAT271, then inspect the supported
   selection-aware behavior with MAT271 if exposed by the final interface. Explain that
   co-requisites can be satisfied in the same semester. Do not promise a UI interaction that
   the reviewed implementation does not expose.
4. **Story branch only.** Build a tentative selection in the catalog. The fixture student's stored credit limit is
   21 (`fixtures/synthetic/students.json`). Compare the server total to that limit, add known
   courses until the total exceeds it and verify the warning. Selection can include a locked
   course for planning, but it does not submit registration.
5. **Story branch only.** Remove courses until the total is at or below the limit. Equality must not warn. Clear the
   selection and verify the empty state. Search while courses are selected and confirm the
   selection remains visible and removable.
6. Use the automated API/UI tests and workbook failure cases to demonstrate unavailable
   requests and retry (on `main`) and, from the story branch, unknown codes and duplicate
   selections. Record manual checks only if they
   were actually run. An incomplete total must not appear safe.
7. Show graph validation tests for a requires cycle, unknown reference, reciprocal
   co-requisites and failed import rollback. This story is a data capability, so test evidence
   is its demonstration rather than an invented administration screen.

## Record after the demo

TODO(team): tester/date/commit, scenarios executed, actual observations, failures, accessibility
checks, audience, Product Owner decision and follow-up issue references. Copy actual results to
the appropriate workbook QA execution fields. Preserve any failure and its recovery steps.
