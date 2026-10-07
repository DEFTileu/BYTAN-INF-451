---
name: ai-ml-engineering
description: How BYTAN's registration assistant is engineered — the LLM is an interface, deterministic services decide. Covers context, prompts, tools, structured output, state, grounding, RAG, evals, observability. Use for any change under backend/app/ai/.
---

# AI/ML engineering — BYTAN

```text
The LLM understands and explains. Deterministic BYTAN services decide.
```

That sentence is the whole design. Everything below follows from it.

## Division of labour

| The model does | The backend does |
|---|---|
| understand a natural-language request | determine eligibility |
| extract intent | check prerequisites |
| extract preferences | validate selected co-requisites |
| select a tool | detect timetable conflicts |
| combine tool results | build timetables |
| explain a structured result in English | rank recommendations |
| | validate that a course or section exists |

The right-hand column lives in `backend/app/domain/`, reached through `app/services/`, exposed as
typed tools in `app/ai/tools/`. It is unit-tested without a model and reproducible between runs.

**Never move a rule from the right column into a prompt** to make the assistant seem smarter. A
prompt-encoded rule is unverifiable, changes silently with the model version, and cannot be
defended at the exam. If an engine does not exist yet, the assistant says it cannot do that yet.

## The turn

```text
user message
    ↓
conversation state (saved preferences, current cart)
    ↓
intent + preference extraction        ← model, structured output
    ↓
tool selection / structured call      ← model
    ↓
BYTAN deterministic engine
    ↓
structured result  (ok | validation_error | insufficient_data | system_error)
    ↓
grounded explanation                  ← model, may only restate the structured result
```

Worked example:

> Build me a timetable with no classes before 10:00 and preferably a free Friday.

```json
{
  "intent": "build_timetable",
  "preferences": { "earliest_start": "10:00", "preferred_free_days": ["friday"] }
}
```

The model calls `build_timetable`. It does not invent a schedule. If the tool returns no feasible
timetable, the answer names the blocking pair of sections the tool reported — not a guess about
which course to drop.

## Grounding — the one rule

**No fact without a tool result.** If a claim about a course, section, prerequisite, verdict,
schedule or seat count is not in a tool result in this turn's context, the assistant does not state
it. Not as a hedge, not as an example, not as "typically".

When a tool returns `insufficient_data`, say so plainly and name what is missing. That is a correct
answer, not a failure to be smoothed over.

## Package layout

```text
backend/app/ai/
  prompts/        system instructions and templates — versioned, no domain rules
  tools/          typed tool contracts + dispatch into app/services
  schemas/        Pydantic models for intents, preferences, tool I/O
  orchestration/  the turn loop, provider interface, conversation state
  evals/          eval cases and the harness — run in CI without a live model
```

Only `orchestration/` imports a provider SDK. Swapping model or provider must be a one-package
change.

## Reference

| File | Read it when |
|---|---|
| [context-engineering.md](context-engineering.md) | deciding what goes into a call |
| [prompting.md](prompting.md) | writing or changing a system instruction |
| [tool-calling.md](tool-calling.md) | adding or changing a tool |
| [structured-output.md](structured-output.md) | extracting intent or preferences |
| [rag.md](rag.md) | tempted to add a vector database |
| [evals.md](evals.md) | any change to AI behaviour — required |
| [observability.md](observability.md) | logging, tracing, cost and latency |
| [examples.md](examples.md) | you want a worked good/bad pair |

## Privacy

Prompts, tool arguments, logs and traces carry anonymized, normalized data only — no student ID, no
name, no raw transcript, no credential. Redaction happens where the trace is written, not in the
caller. See `docs/project-brief.md`.

## Definition of done for an AI change

- [ ] no domain rule moved into a prompt
- [ ] every new tool has typed input, typed output and the four-way status
- [ ] eval cases added or updated, and they pass without a live model call
- [ ] no identifying data reachable by a prompt, tool argument, log or trace
- [ ] model choice, typical token cost and round-trips stated in the PR
