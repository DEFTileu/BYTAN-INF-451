# Tool calling

A tool is the boundary between the model and BYTAN's deterministic engines. It is a contract, not
a convenience wrapper.

## Every tool must

- take a Pydantic input model — no free-form strings, no `dict[str, Any]`;
- return a Pydantic output model;
- return exactly one status: `ok` / `validation_error` / `insufficient_data` / `system_error`;
- call an application service — never the database, never `app/domain` directly, never the SDU
  portal;
- never return credentials, raw SDU payloads, internal ids or identifying student data;
- be documented field by field: the description is the model's only instruction manual.

## The four statuses

| Status | Means | The assistant should |
|---|---|---|
| `ok` | the engine answered | explain the result |
| `validation_error` | the arguments were wrong | ask the student for the missing or malformed input |
| `insufficient_data` | the engine cannot answer with the data available | say what is missing — never estimate |
| `system_error` | our bug or an outage | say it failed and that retrying may help; never invent a fallback answer |

Collapsing these into "error" is the single most common way a grounded assistant starts guessing:
the model cannot tell "you gave me a bad date" from "we have no transcript for you" and will paper
over both.

## Expected tool surface

```text
get_available_courses      get_course_details        get_prerequisites
check_eligibility          explain_locked_course     recommend_courses
detect_conflicts           build_timetable           compare_timetables
update_preferences         get_registration_cart     update_registration_cart
```

Each maps to one service call. If a tool needs three service calls and a decision between them, the
decision belongs in a service, not in the tool and certainly not in the model.

## Design rules

- **Name for the question, not the table.** `explain_locked_course`, not `query_prereq_edges`.
- **One tool, one job.** A `courses` tool with a `mode` parameter is three tools wearing a coat, and
  the model will pick the wrong mode.
- **Make the wrong call impossible.** Enums over free strings, required fields required, ranges
  constrained. A tool that cannot be called wrongly does not need a prompt telling the model how to
  call it.
- **Return reasons, not just verdicts.** `check_eligibility` returns the missing prerequisites;
  `recommend_courses` returns per-signal contributions. The explanation the student reads is built
  from the same structure that decided — not from a second path that can disagree.
- **Return little.** Twelve ranked courses with reasons, not the catalog. Pagination and filtering
  belong in the tool's input.
- **Be deterministic.** The same arguments and the same fixture produce the same result, so an eval
  can assert it.

## Mutating tools

`update_registration_cart` and `update_preferences` write. They:

- validate against the same domain rules as the HTTP API — never a looser path because "it's the
  assistant";
- are idempotent where possible;
- return the new state so the model does not have to remember what it changed;
- never submit anything to the live SDU portal. That capability does not exist anywhere in BYTAN.

## Adding a tool

1. Pydantic input and output models in `app/ai/schemas/`.
2. The tool in `app/ai/tools/`, dispatching to one service.
3. Field descriptions written for the model, not for us.
4. Eval cases: the happy path, a wrong-arguments case, and an `insufficient_data` case.
5. Mention it in the system prompt's tool policy only if the choice is genuinely ambiguous.
