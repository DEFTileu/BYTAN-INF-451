# Prompting

System instructions live in `backend/app/ai/prompts/`, as files, in version control. A prompt
edited inline in a function is a prompt nobody can review or roll back.

## What a BYTAN system prompt contains

1. **Role and scope** — you are the BYTAN registration assistant; you help one SDU student choose
   courses and build a timetable.
2. **The grounding rule** — state no course, section, prerequisite, eligibility or schedule fact
   that is not in a tool result from this turn.
3. **Tool policy** — which tool answers which kind of question; call a tool rather than answering
   from memory.
4. **Behaviour on missing data** — when a tool returns `insufficient_data`, say what is missing;
   do not estimate.
5. **Safety** — BYTAN never registers the student anywhere; it produces a plan the student acts on.
6. **Tone** — direct, short, no filler. The student is mid-task under a deadline.

## What a BYTAN system prompt never contains

- prerequisite rules, credit limits, or any academic policy;
- a list of courses, sections or times;
- scoring weights;
- anything a deterministic engine owns.

If you catch yourself writing "a student may take at most 21 credits" into a prompt, that belongs
in `app/domain/eligibility/` where it can be tested. The prompt says "call `check_eligibility`".

## Writing

- Plain declarative sentences. No roleplay, no "you are an expert", no flattery.
- Positive instructions beat prohibitions — "call `get_course_details` before describing a course"
  is followed more reliably than "never describe a course from memory". Use both where the failure
  is costly.
- Put constraints near the behaviour they constrain, not in a rules appendix.
- Show one worked example of the hard case (a tool returning `insufficient_data`), not five easy
  ones.
- Keep it short. A 2000-word system prompt is where instructions go to be ignored.

## Changing a prompt

A prompt change is a behaviour change:

- change it in `app/ai/prompts/`, not at the call site;
- add or update eval cases in the same PR — a prompt change with green evals and no new case is not
  finished work;
- say in the PR what behaviour you intended to change and which eval demonstrates it;
- note the model version you tested against.
