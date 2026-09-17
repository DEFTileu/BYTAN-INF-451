# Architecture — Intelligent Course Registration Assistant

Design decisions, 2026-09-10. Update this file when a decision changes; it feeds the sprint
hand-ins and the final defence.

## Key domain insight

At SDU the portal already tells a student **which courses** they must take this semester (the
individual study plan). Each course is then split into sections — a lecture section (`04-N`) and a
practice section (`15-P`) — and the student picks **one of each**. So the hard part of registration
is not "what to take", it is **which combination of sections fits together**, given the student's
preferences and the seats still free.

That is where our service earns its grade: the portal shows the options, it does not assemble a
timetable for you and does not explain why a combination fails.

## Pipeline

```
SDU portal
   │  (read-only, own account)
   ▼
[1] SDU adapter ──────► fixtures/*.json   (normalized snapshot, anonymized)
   ▼
[2] Domain model: courses · sections (N/P) · time slots · transcript · prerequisites
   ▼
[3] Eligibility checker ──► eligible / not eligible + reason
   ▼
[4] Course recommender ──► ranked list of courses to take this semester
   ▼
[5] Timetable builder ───► conflict-free (lecture + practice) combinations, scored by preference
   ▼
[6] Chatbot ─────────────► natural-language front end over 3–5
```

Every stage reads the stage above through a fixed data contract, never through the portal.
**Only [1] talks to SDU.** This is what lets the demo run after the registration window closes.

## [1] SDU integration

- Read-only. One module, owned by Tileuzhan.
- Output is a **normalized JSON snapshot** committed as a fixture (anonymized), not a live call
  inside the app. Everything else in the project is developed against that snapshot.
- Re-export the snapshot when the portal data changes; keep the fixture format stable.
- **Out of scope: no automatic submission of a real registration to the live portal.** The
  assistant produces a plan; a human presses the button in the portal. Auto-registering into a
  live university system is an irreversible action against a shared production service and is not
  something a course project should do. Our own "register" story writes to **our** database only.

## [2] Data model (minimum)

| Entity | Fields that matter |
|---|---|
| Course | code, title, credits, type (mandatory/elective), department |
| Section | course code, kind (`N` lecture / `P` practice), number, instructor, capacity, free seats |
| TimeSlot | section, weekday, start, end, room |
| Student | program, year, credit limit, completed courses (code + grade), current plan |
| Prerequisite | course → required course(s), co-requisites |

Sections are the atomic unit — conflicts, capacity and preferences all live at section level.

## [3] Eligibility & the prerequisite graph — do we need it?

**Yes, but a small one.** Argument for cutting it: the portal already hides courses you cannot
take, so a checker looks redundant. Argument for keeping it — three things the portal does not do:

1. **Explanation.** "Locked because you have not passed INF 251" is our feature, not the portal's.
2. **Forward planning.** Which courses does taking X *unlock* next semester? This is the whole
   reason a graph beats a flat list, and it is the strongest demo moment.
3. **Credit limit and co-requisites** across the whole selection, not per course.

Scope it as: an **adjacency list over our own program's ~40–60 courses**, not the university
catalog, not a graph database. `{course: [prerequisites]}` in JSON plus a traversal function is
enough. Eligibility = `prerequisites ⊆ completed ∧ credits + course.credits ≤ limit`.

## [4] Recommendation — how it works

Two layers. Do not mix them up: they answer different questions.

### Layer A — which courses (course level)

Input: study plan, completed courses, credit limit, eligibility results.
Output: ranked list of courses for this semester.

Score = weighted sum of:

| Signal | Why |
|---|---|
| Mandatory this semester in the study plan | highest weight — these are not optional |
| Unlocking power (how many future courses this one opens) | takes a bottleneck course early |
| Fits the remaining credit budget | a course that overflows the limit is useless |
| Student's stated interest / department | the "preference" part |
| Retake needed (failed / low grade) | must be scheduled first |

Since the portal hands us the required list, Layer A is mostly **ordering and elective choice**,
not free-form discovery. Keep it explainable — every recommendation shows its reason (story 15).
A transparent weighted score beats an opaque model here: on the defence you must justify it.

### Layer B — which sections (timetable level)

This is the "расписание по хотелке студента" part and the real algorithm of the project.

Input: chosen courses, all their `N` and `P` sections with time slots, student preferences.
Output: complete conflict-free timetables, ranked.

- **Constraint satisfaction:** pick exactly one `N` and one `P` per course such that no two chosen
  slots overlap and no section is full.
- **Search:** backtracking with pruning. The search space is small (≈ 5 courses × a handful of
  sections), so exhaustive search with early conflict cut-off is enough — no solver library needed.
- **Hard constraints:** time overlap, section capacity, one lecture + one practice per course.
- **Soft preferences (scored, not enforced):** no classes before 9:00, minimum gaps between
  classes, a free day, preferred instructor, campus/building continuity.
- **When no solution exists:** report *which pair of sections* makes it impossible and propose the
  smallest change (swap one section, drop one course) — story 13.

Conflict detection is not a separate feature here; it is the hard constraint inside this search.
It is still demoed on its own for the grade (story 12).

## [6] Chatbot

A thin natural-language layer: intent recognition → call the engines above → render the answer.
It must never invent course data — every answer comes from the pipeline. Typical intents:
"what can I take?", "why is X locked?", "build me a schedule with no morning classes",
"what conflicts with Y?".

## Risks

| Risk | Mitigation |
|---|---|
| Registration window closes, portal access is gone | fixture snapshot taken early (sprint 2) |
| Portal HTML/API changes | only the adapter breaks, the rest reads JSON |
| Real student data leaks into git | anonymize in the adapter, own account only |
| Timetable search explodes on large inputs | prune on first conflict, cap at N solutions |
