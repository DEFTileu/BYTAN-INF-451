# Processed course materials — index

Agents read **only** the `.md` files listed here. The originals in `docs/raw_lectures/`
(`.pptx`, `.pdf`) are archive material and must not be parsed during normal work.

| Week | File | Type | Source | Status |
|---|---|---|---|---|
| 01 | [week-01-practice-01.md](week-01-practice-01.md) | Practice | `INF 451 Practice 1.pptx` | ✅ processed |
| 02 | — | — | — | ⬜ not received |
| 03 | — | — | — | ⬜ not received |
| 04 | — | — | — | ⬜ not received |
| 05 | — | — | — | ⬜ not received |
| 06 | — | — | — | ⬜ not received |
| 07 | — | — | — | ⬜ not received |
| 08 | — | Midterm | — | ⬜ not received |
| 09 | — | — | — | ⬜ not received |
| 10 | — | — | — | ⬜ not received |
| 11 | — | — | — | ⬜ not received |
| 12 | — | — | — | ⬜ not received |
| 13 | — | — | — | ⬜ not received |
| 14 | — | — | — | ⬜ not received |
| 15 | — | Final presentation | — | ⬜ not received |

Course syllabus lives one level up: [../syllabus.md](../syllabus.md).

## Adding a new lecture

1. Drop the original into `docs/raw_lectures/` with its original name.
2. Dump its text: `python3 scripts/extract_material.py "docs/raw_lectures/<file>"`
3. Write `docs/lectures/week-XX-<lecture|practice>-NN.md` following the structure of week 01:
   header block (source, type, lecturer, processed date) → agenda → content sections →
   graded artifact formats → links → slides without text → *What this means for our project*.
4. Update the table above.
5. Commit the raw file and the processed `.md` together.

Rules for the processed file: keep every definition, template column, deadline, link and grading
rule verbatim; drop decorative filler; never invent content that is not in the source; mark
image-only slides explicitly instead of guessing what they showed.
