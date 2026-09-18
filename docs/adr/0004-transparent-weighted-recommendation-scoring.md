# ADR-0004 — Transparent weighted scoring, not a learned model

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

"Recommendation system" is one of the four graded capability areas. The obvious reading is
collaborative filtering or an embedding model. We have one semester, one real transcript, and a
final exam where every team member must justify the output.

## Decision

Recommendations are a weighted sum of named signals (mandatory in the study plan, retake needed,
unlocking power, credit-budget fit, stated interest). Every returned recommendation carries the
list of signals that contributed and their weights.

## Alternatives considered

- **Collaborative filtering.** Needs registration histories of many students — data we are not
  allowed to collect (`docs/project-brief.md`, privacy rules).
- **An LLM ranking the courses.** Unjustifiable at the defence, non-reproducible between runs, and
  it would make the model an authority over academic facts, which
  [ADR-0005](0005-llm-as-interface-not-authority.md) forbids.
- **Learning weights from our own data.** One student's history is not a training set.

## Consequences

- Ranking is deterministic and unit-testable, and "why was this recommended?" is answered from the
  same structure that produced the score — no second explanation path that can disagree with it.
- Weights are a product decision owned by the Product Owner, not a tuning exercise.
- If the team later wants a learned component, it ranks *within* the eligible set and must still
  emit per-signal reasons.
