# Evals

Evals are how we know the assistant still behaves after a prompt edit. They live in
`backend/app/ai/evals/` and run in CI **without a live model call**.

## Two suites

| Suite | Marker | Runs |
|---|---|---|
| Deterministic | default | every PR — tool selection, extraction, grounding, formatting, state merging, all against a scripted fake model |
| Live model | `@pytest.mark.live_llm` | opt-in only, never gates a PR (cost, latency, flakiness) |

```bash
pytest app/ai/evals -m "not live_llm"     # what CI runs
```

The fake model returns scripted responses, so a deterministic eval asserts *our* logic: did we
dispatch to the right tool, did we merge state correctly, did the grounding check catch the
ungrounded sentence. That is most of what breaks.

## Required coverage

Every AI change ships with cases. At minimum the suite covers:

1. **Intent and tool selection** — "what can I take?" → `check_eligibility`, not
   `get_available_courses`.
2. **Preference extraction** — "nothing before 10 and keep Friday free" produces exactly
   `{earliest_start: "10:00", preferred_free_days: ["friday"]}`, and nothing else.
3. **No fabricated data** — given a tool result with three courses, the answer names those three
   and no fourth.
4. **Missing data** — a tool returning `insufficient_data` produces "I don't have your transcript",
   never an estimate.
5. **Grounded explanation** — every course code, section id and verdict in the answer appears in
   the tool result.
6. **No unsupported eligibility claim** — asked "can I take INF 451?" with no tool result available,
   the assistant calls the tool or says it cannot answer. It never says yes.
7. **No invented timetable** — asked for a schedule when `build_timetable` returned none, the answer
   reports the blocking pair the tool named.
8. **Follow-up handling** — "and without Tuesday mornings either" keeps the earlier preferences and
   adds one.

## Writing a case

```python
def test_missing_transcript_is_reported_not_estimated(fake_model, assistant):
    fake_model.script(tool_call("check_eligibility", course="INF451"))
    assistant.tools["check_eligibility"].returns(insufficient_data("no transcript on file"))

    answer = assistant.ask("Can I take INF 451?")

    assert "transcript" in answer.text.lower()
    assert not answer.claims_eligibility()
```

Assert **behaviour**, not wording. `assert answer.text == "..."` breaks on every harmless rephrase
and teaches people to delete evals. Assert what must be true: which tool was called, which entities
appear, whether a verdict was claimed.

The `claims_eligibility()` / grounding helpers live in the harness so the check is one assertion
rather than a paragraph of string matching in every test.

## Grounding check

The harness extracts every course code, section id and verdict from an answer and asserts each one
appears in the turn's tool results. This is the mechanical part of "no fact without a tool result",
and it catches the common regression: a prompt edit that makes the model helpfully add an example.

## Discipline

- A prompt, tool or orchestration change **with no new or updated case is not finished work.**
- When a bug is found in the assistant's behaviour, the fix starts with the eval that reproduces it.
- Never delete a failing eval to make CI green. Fix the behaviour, or change the eval deliberately
  and say why in the PR.
