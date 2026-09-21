# Structured output

Two places in a BYTAN turn need the model to emit structure rather than prose: intent extraction
and preference extraction. Both are Pydantic models in `app/ai/schemas/`.

## Intent

```json
{
  "intent": "build_timetable",
  "preferences": {
    "earliest_start": "10:00",
    "preferred_free_days": ["friday"]
  }
}
```

`intent` is an enum, not a string — the set of things BYTAN can do is finite and known. An
unrecognised request maps to `unsupported`, which the assistant answers honestly ("I can't do that
yet"), rather than to the nearest tool.

## Rules

- **Enums everywhere a set is closed.** Weekdays, intents, course kinds, statuses. A free-text
  field is a field you will have to normalise later, badly.
- **Typed values, not strings.** `earliest_start` is a time, `max_credits` an integer. Validate at
  the boundary; a `ValidationError` is a `validation_error` tool status, not an exception the user
  sees.
- **Optional means absent, not empty.** If the student said nothing about Fridays,
  `preferred_free_days` is absent. `[]` means "no preference about free days" and the difference
  matters when merging into saved state.
- **Never let extraction assert an academic fact.** The schema has no `is_eligible` field and no
  `completed_courses` field. Extraction captures what the student *said they want*. What is *true*
  comes from tools.
- **Additional properties are rejected.** A model inventing a field is a bug to surface, not to
  tolerate.

## Merging into state

Extraction produces a delta; the conversation state is the accumulator. Merge explicitly:

- an absent field leaves the stored value alone;
- an explicit value overwrites;
- a clearing intent ("actually mornings are fine") must produce an explicit null, not an absence —
  otherwise a preference can never be removed, and the assistant will keep honouring a constraint
  the student withdrew three turns ago.

## Validation failures

Retry once with the validation error appended to the context; if it fails again, ask the student a
direct question. Never hand-repair malformed model output with a regex — you will encode a
plausible wrong value and it will never surface again.
