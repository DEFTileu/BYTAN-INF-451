# Offline Sprint 3 demo procedure

This is a prepared script. No demo attendance or outcome is asserted. Refreshed 2026-10-14;
the steps were **not re-run** in this refresh. Updated 2026-10-15 for the re-land PRs.

**What can be shown from `main` (`caa0d5c`):** steps 1, 3 (partly), 6 and 7 — the prerequisite
graph and per-course server verdicts with their reasons. **What cannot yet:** the expanded
locked-course explanation (step 2) and the selection credit total (steps 4–5). They exist in open
draft PRs [#89](https://github.com/DEFTileu/BYTAN-INF-451/pull/89) (story #11) and
[#90](https://github.com/DEFTileu/BYTAN-INF-451/pull/90) (story #12), re-landed on top of `main`.
Check out the PR branch to demo them and say so; do not present them as `main` behaviour until a
human merges them. The credit total is advisory only: credit limits are not enforced since PR
#79.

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
   branch `story/BYTAN-22-lock-explanations-on-main` (story #11, PR #89).
3. Inspect INF361 without selecting its co-requisite MAT271, then inspect the supported
   selection-aware behavior with MAT271 if exposed by the final interface. Explain that
   co-requisites can be satisfied in the same semester. Do not promise a UI interaction that
   the reviewed implementation does not expose.
4. **PR #90 branch only.** Build a tentative selection in the catalog. The limit shown is the signed-in student's;
   the fixture student's is 21 (`fixtures/synthetic/students.json`). An unknown limit shows
   "Semester credit limit unknown" and never a warning. Compare the server total to that limit, add known
   courses until the total exceeds it and verify the warning. Selection can include a locked
   course for planning, but it does not submit registration.
5. **PR #90 branch only.** Remove courses until the total is at or below the limit. Equality must not warn. Clear the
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
