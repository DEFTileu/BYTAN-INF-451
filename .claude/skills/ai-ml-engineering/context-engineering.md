# Context engineering

Context is a budget, not a container. The question is never "what could I include?" but "what is
the minimum that makes this turn correct?"

## Priority order

```text
1. live deterministic tool/backend result
2. current normalized application data
3. conversation state / explicitly saved preferences
4. BYTAN project and domain documentation
5. model general knowledge
```

For any student- or course-specific fact, level 5 is **not a source of truth**. The model knows
what a prerequisite is in general; it does not know whether this student passed INF 251.

Higher levels win. If the conversation state says the student wants Fridays free and the tool
result says no Friday-free timetable exists, the tool wins and the assistant says so.

## What never goes into a call

- the whole database, or a whole table;
- a full transcript — pass the derived facts the tool needs;
- the repository, or files "for context";
- the entire conversation history, verbatim, every turn;
- anything identifying: student id, name, email, national id, raw portal payloads.

## What to include

- the current user message;
- a compact conversation summary plus the last few turns verbatim;
- the structured state object (preferences, cart) — small, typed, and the same shape every turn;
- **only** the tool results relevant to this turn;
- the system instruction.

## Selecting, not concatenating

When a tool returns 60 courses and the student asked about mornings, pass the courses with morning
sections, not all 60 with a note to ignore the rest. Filtering in code is cheaper, faster and more
reliable than asking the model to ignore things — and a model that has been told to ignore data
will occasionally cite it.

## Growth over a conversation

State grows; context must not grow with it. Keep a rolling summary of resolved facts plus the last
N turns. When the summary is regenerated, it is regenerated from structured state, never from the
model's own prose about earlier prose — that is how a preference the student never expressed
appears in turn nine.

## Separate preference from truth

```json
{
  "preferences": {"avoid_before": "10:00", "preferred_free_days": ["friday"]},
  "academic":    {"source": "tool", "completed_credits": 96, "credit_limit": 21}
}
```

The first is what the student wants; the second is what is true. They are stored separately,
rendered differently, and only the second may ever justify an eligibility statement. A student
saying "I'm sure I passed INF 251" is a preference-level claim, not evidence.
