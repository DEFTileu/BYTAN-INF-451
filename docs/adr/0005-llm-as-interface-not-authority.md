# ADR-0005 — The LLM is an interface, deterministic services decide

- **Status:** Accepted
- **Date:** 2026-09-18
- **Issue:** BYTAN-47

## Context

The registration assistant is the most visible feature and the easiest one to fake: a capable
model with the catalog in its context will happily answer "yes, you can take INF 451" and build a
timetable out of thin air. Both answers are sometimes right, and a student cannot tell which time.

## Decision

The model may only: understand the request, extract intent and preferences, choose a tool, and
explain a structured result in natural language. Eligibility, prerequisites, credit limits,
conflict detection, timetable construction and recommendation scores come from
`backend/app/domain/` through typed tools in `backend/app/ai/tools/`.

Every tool result is one of `ok` / `validation_error` / `insufficient_data` / `system_error`. If a
fact is not in a tool result, the assistant does not state it.

Provider access sits behind one interface in `app/ai/orchestration/`; no other package imports a
vendor SDK.

## Alternatives considered

- **Put the rules in the system prompt.** Faster to demo, unverifiable, and it silently changes
  behaviour whenever the prompt or the model version changes.
- **Let the model call the database directly.** Removes the boundary that makes grounding checkable.
- **No LLM, a menu-driven UI.** Loses a graded capability area.

## Consequences

- Every AI behaviour change ships with eval cases in `backend/app/ai/evals/`, which run in CI
  without a live model call.
- The assistant is bounded by what the engines can do — an unimplemented engine means "I can't do
  that yet", not a plausible-sounding guess.
- Swapping model or provider is a change in one package.
