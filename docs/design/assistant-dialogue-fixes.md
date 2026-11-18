# Assistant dialogue corrections

The user approved fixing the dialogue failures identified in the chat audit using Luna.
The audit inspected an older checkout. The implementation starts at current main (ba14f18),
where `server/` is authoritative and `backend/` is reference-only.

## Scope and approach

Reproduce the user-visible failures on the current assistant before changing anything.
Use existing tools and plan operations; keep the current v1/v2 feature flag and transport.
Correct bounded offline parsing, preserve negation, and clarify ambiguous commands without
mutating the plan. The live model already receives the original escaped request, so do not
port the old keyword-only privacy filter or weaken existing privacy boundaries.

Course removal must remove only the requested course, subject to existing mandatory-course
confirmation. A negated removal must not remove it. Replacing a free day must replace that
day, retaining unrelated wishes. Adding a free day must retain previous days. Clearing a
time restriction must clear only that field; clearing all wishes must clear supported fields.
Do not infer a positive constraint from a negated one. Support the concrete Russian, English
and Kazakh cases in the implementation plan. Unknown or ambiguous text must not change state.
If the offline router cannot reliably handle both clauses of a combined course-and-preference
request, it must clarify before applying either clause. Day replacement must not interpret
moving classes to a day as making that day free. Explicit hard/soft wording overrides inherited
preference strength; an unspecified replacement retains the old strength.

Recommendations, undo, tool-backed summaries, prerequisites and production-path evals already
exist in the new server. Verify them and close obsolete findings with evidence rather than
duplicating those features. Extend recommendation routing for ordinary requests if missing.
No new academic rules, frontend redesign, automatic portal registration or runtime flag changes.

Tests must be isolated from ambient LLM credentials and live models must remain explicit opt-in.
Use an isolated local PostgreSQL database; never DATABASE_URL or production credentials.

## Alternatives

Fixing the historical backend would not change the current app. Replacing the entire agent
would discard existing verified plan/undo/confirmation behavior. Targeted parser corrections
plus regression tests are the implementation choice for this request.
