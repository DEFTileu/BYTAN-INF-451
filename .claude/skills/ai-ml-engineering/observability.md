# Observability, cost and latency

You cannot debug what you cannot see, and you cannot ship what you cannot afford.

## What to record per turn

- turn id and conversation id (opaque, not the student id);
- intent and extracted preferences;
- which tools were called, with arguments and status;
- token counts in and out, per call;
- wall-clock latency, per call and for the turn;
- model and prompt version;
- whether the grounding check passed.

That set answers the three questions that actually come up: why did it answer that, why was it
slow, why did it cost that much.

## Privacy — non-negotiable

Traces are the easiest place to leak a transcript. Redaction happens **where the trace is written**,
not in the caller — a caller that must remember to redact is a caller that will forget.

Never logged: student id, name, email, national id, raw SDU payloads, credentials, cookies, tokens,
grades tied to an identity.

Use a stable pseudonymous conversation id so a session can be followed without identifying anyone.
The same rule applies to any third-party tracing service: if it would receive identifying data, it
does not get used.

## Errors

Distinguish, in the trace and in the metric:

- provider error / timeout / rate limit;
- schema validation failure on model output;
- tool `validation_error`;
- tool `insufficient_data` (not an error — a normal outcome worth counting);
- grounding-check failure (**our bug**, the most important one to alert on).

## Cost and latency

State in every AI PR: which model, why, typical tokens per turn, and how many round-trips.

Cheap wins, in order:

1. **Fewer round-trips.** One tool call beats three. Combining extraction and tool selection into
   one structured call is usually correct.
2. **Smaller context.** Select the relevant tool results instead of passing everything — see
   `context-engineering.md`.
3. **A smaller model for the mechanical step.** Extraction and classification rarely need the model
   that writes the explanation.
4. **Cache the stable prefix.** The system prompt and tool definitions do not change within a
   conversation.

Do not optimise before measuring, and do not report a cost you did not count.
