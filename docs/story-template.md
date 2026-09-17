# Lecturer's user story template — full structure

Source: *Template User Story schedule* (`.xlsx` in Drive, view-only), linked from Practice 1
slide 17. Inspected 2026-09-10.
<https://docs.google.com/spreadsheets/d/1Be7j8iUMkOoLqofL102YvYBFXpK7zNkh/edit>

**The template is not one sheet — it is a set of linked tabs.** Our BYTAN sheet currently has
only the equivalent of `main`.

## Tabs

| Tab | Content |
|---|---|
| `main` | The story list (columns A–N), the Remarks legend, and one filled `Example` row |
| `User Story1` | Detail card for story 1 |
| `US1QATest` | Given/When/Then acceptance criteria for story 1 |
| `User Story 2` | Empty — placeholder for story 2 |
| `US2QATest` | Empty — placeholder for story 2's QA |
| `...` | Empty tab, literally named `...` — meaning "keep repeating the pair per story" |

So the intended pattern is **two extra tabs per story**: `User Story N` + `USNQATest`.

## `main` tab

Columns A–N are the ones we already use. Two things we were doing wrong:

- **`story_title` is a hyperlink** to that story's `User Story N` tab.
- **`QATest` is a hyperlink** to that story's `USNQATest` tab (the example cell reads
  `UserStory1QAT`), **not** a sentence describing the test.

The example row (row 21):

| #story | story_title | story description | est. | class | User_role | Pre-Requirements | QATest | Responsible | Iteration | Deadline |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Track Flex Status *(link)* | As an employee I want to be able… | 3 | LC&HV = yes | Employee | Employee must… | UserStory1QAT *(link)* | Askar Askarov | 1 | 22.02.20 |

Priority legend (rows 13–16) is the Cost/Value one already recorded in `docs/backlog.md`.

## `User Story N` tab — the detail card

Sections, in order, in column A, with `Stakeholders:` in a separate box in column C:

| Section | What goes in it (from the filled example) |
|---|---|
| **"User Story"** | header |
| *title* : *story* | `Track Flex Status : As an employee I want to be able to see my own flex-status and check…` |
| **responsibilities** | what the system must do — "A user must be warned when the flex-status demonstration time is going to be delayed", "Flex-status changing must be in real-time mode" |
| **constraints** | technical limits — "The solution must use available Flex-status Stored Procedures" |
| **tags** | attributes — `Volatility = Medium` |
| **test scripts** | outcome lines: `System: (Pass) …`, `System: (Fail) …`, `System: (Deferred) …` |
| **maintenance** | follow-up work: `Task (New): …`, `Task (Verified): …` |
| **Stakeholders:** | who cares — `Employee` |

## `USNQATest` tab — acceptance criteria

Given/When/Then format. The tab carries the blank template on the left and worked examples on the
right (password recovery, ATM cash withdrawal).

| Field | Meaning |
|---|---|
| User Story | the story description |
| Scenario | the name for the behavior being described |
| Given (a precondition) | the beginning state of the scenario |
| When (something happens) | the specific action the user makes |
| Then (this result) | the outcome of the action in "When" |
| And | used to continue any of the three previous statements |

One story gets **several scenarios** — the example has Scenario 1 (happy path: "See the Flex
status") and Scenario 2 (failure path: "System Delays with showing the Flex status"). Write both:
a story with only a happy path is incomplete.

## What this means for our sheet

1. Our `QATest` column must hold links to QA tabs, not prose.
2. Every story needs its own `User Story N` + `USNQATest` pair. With 26 stories that is 52 tabs —
   unrealistic. Realistic plan: create the pair for the stories of the **current sprint only**,
   which is also how the lecturer's own file is built (story 1 filled, story 2 empty).
3. The `responsibilities` / `constraints` / `tags` / `maintenance` sections have no equivalent in
   what we wrote so far — they need filling per story when its tab is created.
