# AI evals

How we know the assistant still behaves after a prompt, tool or orchestration change.

```bash
pytest app/ai/evals -m "not live_llm"     # what CI runs — no model call, no cost, no flake
pytest app/ai/evals -m live_llm           # opt-in, never gates a PR
```

## How these work

The model is a `ScriptedProvider`: the test says exactly what the "model" returns. So a failing
eval points at **our** logic — tool dispatch, state merging, the grounding check, the failure
copy — not at a model's mood that afternoon. That is most of what actually breaks.

Live-model behaviour is a separate, opt-in suite. It is useful, it is not a gate.

## Coverage required by `.claude/skills/ai-ml-engineering/evals.md`

| # | Case | File |
|---|---|---|
| 1 | correct intent and tool selection (production path: `AssistantPlan`) | `test_local_first_intents.py`, `test_intent_accuracy.py` (per-language and per-intent accuracy gate), `test_guided_assistant.py`; `test_intent_and_tools.py` exercises the legacy `Assistant` path only |
| 2 | correct preference extraction | `test_preferences.py` |
| 3 | no fabricated course or section data | `test_grounding.py` |
| 4 | correct behaviour when a tool returns `insufficient_data` | `test_missing_data.py` |
| 5 | grounded explanation | `test_grounding.py` |
| 6 | no eligibility claim without a tool result | `test_grounding.py` |
| 7 | no invented timetable | `test_grounding.py` |
| 8 | multi-turn follow-up reuses saved preferences | `test_preferences.py` |
| 9 | explicit browser tool actions skip model classification, reuse preferences, and retain missing-data results | `test_interactive_tools.py` |
| 10 | provider outages fall back to deterministic tool results without exposing private errors | `test_interactive_tools.py` |
| 11 | clear EN/RU/KZ requests are routed locally with no provider call; ambiguous, negated and failed-provider requests fall back explicitly; negation survives the privacy filter | `test_local_first_intents.py` (data in `local_first_cases.py`; provider answers are recorded stubs and real provider latency is not measured offline) |

## Writing a case

Assert **behaviour**, not wording: which tool was called, which entities appear, whether a verdict
was claimed. `assert result.text == "..."` breaks on every harmless rephrase and teaches people to
delete evals instead of fixing them.

A prompt, tool or orchestration change with no new or updated case is not finished work.
