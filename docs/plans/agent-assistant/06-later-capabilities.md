# Step 06 — Deferred capabilities and expansion rules

Status: **Deferred. This is not part of the first implementation assignment.**

Read the [overview](README.md) and [Step 00](00-baseline-and-contract.md). Finish and validate the
complete schedule scenario in Steps 01–05 before proposing these extensions. Each extension needs
an explicit assignment with its own behavior and acceptance criteria.

## Expose more existing read capabilities

After the schedule scenario works, the same agent can expose eligibility explanations, conflicts,
course details and recommendations where the existing services support the active data source.
For each tool, inspect its typed input/output, privacy projection, live-service parity, internal
status handling, public result mapping and existing frontend presentation. Add evals for the
specific behavior before enabling it. A tool name in the registry is not sufficient evidence of
a ready live integration.

This expansion can remain in an assigned implementation request if its scope explicitly includes
these capabilities. Do not change recommendation scoring or eligibility rules as part of exposing
an existing service. Do not force their results into an unrelated public intent/DTO to avoid a
proper additive backend schema change and regenerated client.

## Replace one section while fixing the others

The audited [timetable solver](../../../backend/app/domain/timetable/solver.py) accepts course
selection, preferences and a result limit, but has no general locked-section input. Therefore
“replace this practice and leave the rest fixed” cannot be promised by prompt changes alone.

A separately assigned extension would:

1. Specify exactly which section types may be replaced and how linked sections are preserved.
2. Add a typed deterministic fixed-section constraint in the domain/service boundary.
3. Test valid replacement, impossible replacement, missing/incomplete section data and conflicts
   with fixed sections. Preserve existing unrestricted construction behavior.
4. Expose the constraint through a tool/API contract and regenerate the client as needed.
5. Show exactly which selected sections would change before explicit Apply.

Until then, the assistant explains the limitation and can offer a supported full rebuild only
when that is what the user wants. It must not label a full rebuild as a one-section edit.

## Hard time cutoffs

Current earliest/latest times are soft preferences. A true “never before 10:00” constraint needs
an explicit product/domain contract, including behavior when it removes every feasible section.
Do not reinterpret the existing fields as hard constraints. A later extension would add distinct
typed fields and deterministic tests, rather than changing the meaning of saved preferences.

## Stronger proposal provenance, only if required

The current plan uses explicit Apply and existing draft revision validation. If a future feature
requires server proof that a saved selection came from one particular assistant proposal,
consider a minimal typed source-turn/base-revision reference validated against owned history.
First identify the concrete gap and tests. A separate proposals table is not a prerequisite for
the initial agent, and an agent must not invent one as a cleanup.

## Longer-running work and additional infrastructure

Durable background jobs or resumable execution across worker restarts require demonstrated
long-running work beyond the request/next-answer model. Measure that need before proposing a
queue or checkpoint framework. The MVP already has request idempotency and fenced claims;
waiting for a person is not itself a background job.

MCP, multiple runtime agents and a provider migration remain outside the agreed architecture.
Any future proposal must name a user-visible need, the smallest change, existing behavior to
preserve, tests and operational cost. Availability of a framework is not a requirement to use it.
