# Week 01 — Practice 1: Course intro & Agile/Scrum basics

- **Source:** `docs/raw_lectures/INF 451 Practice 1.pptx` (20 slides)
- **Type:** Practice (section 15-P)
- **Lecturer:** Aliya Zhunis — Senior Lecturer, Computer Science Dept., room I204, aliya.zhunis@sdu.edu.kz
- **Processed:** 2026-09-10

## Agenda of the session

1. Getting to know each other
2. Syllabus walkthrough
3. Introduction to Agile / Scrum
4. Q&A

## Why Agile

Over the last 20–30 years project complexity grew sharply — the internet, new technology and
globalization changed the business world. Project goals and scope became much harder to describe
up front, so detailed plans that never change are practically impossible. Agile answers this by
planning and executing the scope **in pieces**, absorbing change between the pieces. Those pieces
are called **iterations**, and each one contains its own detailed planning plus the execution.

## Scrum project structure

- The main phases of a Scrum project are standardized **sprints**.
- Sprints have equal duration, usually **1–4 weeks**.
- Each sprint must deliver a specific part of the product backlog.

## Defining the scope (top-down)

| Level | What it is | Example from the lecture |
|---|---|---|
| **Project goal** | One sentence describing the product | "Create a mobile payment application" (extension of existing financial services) |
| **EPIC** | High-level requirement | "Creation of an electronic wallet"; "Deposit funds to e-wallet"; "Transfer funds to recipients" |
| **User Story** | Detailed description of what the user wants to do, in user language | "As a user, I want to create a wallet by registering through e-mail"; "As a user, I want to top up my wallet using a bank account" |
| **Feature** | Technical task the developers implement | One user story maps to **one or more** features |

All features and user stories collected in one list form the **Product Backlog** — the backbone of
the project scope.

## Scrum lifecycle

Classic (waterfall-ish) software development does design → coding → testing **once** for the whole
product, which regularly causes heavy rework and many changes inside a single project. Scrum
instead designs, codes and tests **one part at a time** before moving to the next:

```
Overall Planning (Sprint 0)
Sprint 1: Backlog planning -> Execute work -> Demo -> Release of completed product
Sprint 2: Backlog planning -> Execute work -> Demo -> Release of completed product
Sprint 3: ...
```

The **Product Owner** must play an active role and always attend the **Planning** and **Demo**
session of every sprint. Everyone in the team needs to collaborate.

## User story template (graded artifact format)

The lecturer's spreadsheet template — every user story we write must carry these columns:

| Column | Meaning |
|---|---|
| `#story` | Unique story number |
| `story_title` | Short name of the user story |
| `story description` | What the user wants to accomplish **and why** |
| `story_estimation / range out of __` | Estimated effort, e.g. 5/10 or 8/13 |
| `HC&HV` | High Complexity & High Value |
| `LC&HV` | Low Complexity & High Value |
| `HC&LV` | High Complexity & Low Value |
| `LC&LV` | Low Complexity & Low Value |
| `User_role` | e.g. Student, Teacher, Administrator, Customer |
| `Pre-Requirements` | Conditions that must be done before starting the story |
| `QA Test` | How the story will be tested / verified |
| `Responsible person in a team` | Team member who implements it |
| `Iteration` | Sprint / iteration number |
| `Deadline` | Planned completion date |

The template file itself has more structure than the slide lists — per-story detail tabs and
Given/When/Then QA tabs. Full breakdown: `docs/story-template.md`.

Template link (from slide 17):
<https://docs.google.com/spreadsheets/d/1Be7j8iUMkOoLqofL102YvYBFXpK7zNkh/edit?usp=sharing&ouid=107431048622011300376&rtpof=true&sd=true>

## Links given in class

- Week 1 materials / syllabus: <https://drive.google.com/drive/folders/17isFKpsD6FCw18yh9Gy3O00PRB2-SfPu>
- Course materials: <https://drive.google.com/drive/folders/16K14MloBo7lErvVuj0ao7IM2xSVVcOf_>
- Practice lesson uses a **grading sheet** and a **Google form**.

## Slides without text

Slides 7, 9, 11, 13, 14 are diagrams/screenshots (Agile vs. waterfall picture, scope pyramid,
scope example, Scrum lifecycle picture, roles & responsibilities of the Product Owner). Their
takeaways are covered by the text above; open the pptx only if a diagram detail is needed.

## What this means for our project

- Our deliverables are sprint-based: 7 sprint deliverables = 25 % of the grade.
- Scope for *Intelligent Course Registration Assistant* must be written as Goal → EPICs → User
  Stories → Features, and mirrored on Trello.
- Every user story we put on the board must be fillable in the 14-column template above.
