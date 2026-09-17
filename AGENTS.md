# AGENTS.md — team BYTAN & agent playbooks

Vendor-neutral entry point. The working rules are in [CLAUDE.md](CLAUDE.md) — read that first;
this file covers **who is who** and **how an agent should behave in each role**.

## 1. Team roster (INF 451, lecture 04-N / practice 15-P)

| # | Student ID | Name | Short name in the sheet | Scrum role | Trello MCP |
|---|---|---|---|---|---|
| 1 | 240103158 | Bakdaulet Omirzak | `Bakosh` | Development Team — recommendation system | ⬜ |
| 2 | 240103107 | Nurdaulet Berdikul | `Nurda` | **Product Owner** — backlog, priorities, contact with lecturer | ⬜ |
| 3 | 240103130 | Toleubek Yerassyl | — | **Scrum Master** — sprint ceremonies, board hygiene, deliverable assembly | ⬜ |
| 4 | 240103111 | Alpamys Naukan | — | Development Team — schedule conflict detection + eligibility checking | ⬜ |
| 5 | 240103112 | Tileuzhan Sairanbek | `Tikow` | Development Team — registration chatbot + repo owner (GitHub `DEFTileu`) | ✅ |

PO and Scrum Master are agreed by the team (2026-09-10). The capability split inside the
Development Team can still move — change the table if it does. Update the "Trello MCP" column to ✅ when that member has the Trello MCP server
connected in their Claude client; **all five must be ✅** before sprint 1 is handed in.

### Connecting the Trello MCP (each member, once)

1. Get a Trello API key + token for your own account.
2. Add the Trello MCP server to your Claude client (desktop connector settings, or
   `claude mcp add` in the CLI) with those credentials.
3. Verify: ask the agent to list boards — the **BYTAN** board
   (https://trello.com/b/6Ga8sBtp/bytan) must appear.
4. Tick your row above and commit.


## 2. What roles a Scrum project actually needs

Two different things are called "role" in this course — do not mix them up.

### (a) Scrum roles — who is who in the team (3 mandatory)

| Role | How many | Responsibility | Ours |
|---|---|---|---|
| **Product Owner** | 1 | Owns the product backlog and priorities, decides *what* is built and in which order, talks to the customer (= lecturer), accepts or rejects the sprint result. Must attend every Sprint Planning and Demo (week 01 slide). | **Nurdaulet Berdikul** |
| **Scrum Master** | 1 | Runs the ceremonies (planning, daily, review/demo, retrospective), keeps the Trello board and the story sheet clean, removes blockers, assembles the sprint hand-in. Not a boss — a facilitator. | **Toleubek Yerassyl** |
| **Development Team** | 3–9 | Self-organizing, cross-functional; estimates stories, does design + code + test, delivers a working increment each sprint. | **Bakdaulet, Alpamys, Tileuzhan** |

With 5 people the standard split is exactly this: 1 PO + 1 SM + 3 developers. Everything else
(analyst, designer, QA, DevOps, tech writer) is a **hat inside the Development Team**, not a
separate Scrum role. For our project the useful hats are:

| Hat | Why our project needs it | Ours |
|---|---|---|
| Backend / data | Course catalog, sections, timetable, transcripts — everything else depends on it | Toleubek (SM) |
| Algorithms | Recommendation engine + conflict/eligibility rules | Bakdaulet, Alpamys |
| Frontend / chatbot | Registration chatbot UI and the pages already in the backlog | Tileuzhan |
| QA | Fills the `QATest` column and actually runs the checks before the demo | rotates each sprint |
| Documentation | Sprint deliverables, final presentation | Nurdaulet (PO) + Toleubek (SM) |

Every team member must still be able to explain the whole project — the final exam is a defence.

### (b) `User_role` in the story sheet — who the story is written *for*

Not team members. These are the actors of our system, and the graded template requires this
column. For *Intelligent Course Registration Assistant*:

| User role | Typical stories |
|---|---|
| **Student** (primary) | register/login, browse courses, get recommendations, see conflicts, ask the chatbot, submit registration |
| **Academic advisor** | review a student's plan, approve/reject an override, see why a course was recommended |
| **Administrator / Registrar** | manage the catalog, sections and timetable, set prerequisites and credit limits, open/close the registration period |
| *(optional)* **Instructor** | see the roster and capacity of their section |

Right now every row in the sheet says `Student` — advisor and administrator stories are missing.

## 3. Project split

| Capability | Owner | Notes |
|---|---|---|
| Recommendation system | Bakdaulet Omirzak | suggests courses fitting the student's program, completed courses and interests |
| Data model & catalog | Toleubek Yerassyl | courses, sections, timetable, transcripts, prerequisite graph — the foundation |
| Schedule conflict detection | Alpamys Naukan | detects timetable overlaps between selected sections |
| Eligibility checking | Alpamys Naukan | prerequisites, co-requisites, credit limits, program rules |
| Registration chatbot | Tileuzhan Sairanbek | conversational entry point over the three engines above |
| Backlog & documentation | Nurdaulet Berdikul (PO) | goal → EPIC → story → feature, per week 01 template |
| Board, sprints, hand-ins | Toleubek Yerassyl (SM) | Trello ↔ `weeks/sprint-XX/` stay in sync |

## 4. Backlog sheet

The user-story sheet is at
<https://docs.google.com/spreadsheets/d/1ESr--O2f3eqb9-60THlUHsBDp0n42Z8FidnnsC8jBNQ/edit?gid=0#gid=0>;
its Markdown snapshot and the list of gaps to close is `docs/backlog.md`.

## 5. Agent playbooks

An agent working in this repo takes one of these hats. State which one you are using when the
task spans more than a couple of steps.

### Lecture processor
Trigger: a new `.pptx`/`.pdf` lands in `docs/raw_lectures/`.
1. `python3 scripts/extract_material.py "<file>"` — never open the binary in context.
2. Write `docs/lectures/week-XX-<lecture|practice>-NN.md` in the week 01 structure.
3. Update `docs/lectures/README.md`.
4. Report what was image-only and therefore not captured.
Never summarise away a template, deadline, link or grading rule.

### Backlog agent
Works with the Product Owner. Turns the project goal into EPICs → user stories → features,
keeps `docs/project-brief.md` authoritative, and fills every column of the week 01 user story
template. Estimations and HC/HV classification are proposed by the agent, **decided** by the team.

### Trello agent
Reads the board before writing to it, mirrors backlog items as cards (title `#<id> <title>`,
full template in the description, member + due date set), and never moves, archives or deletes a
card without an explicit instruction. If the Trello MCP is unavailable, it reports that and stops.

### Sprint deliverable agent
Assembles `weeks/sprint-XX/` from the board state and the sprint's stories: sprint goal,
backlog snapshot, what was done, demo notes, retrospective, next sprint plan. Cross-checks the
grading sheet before writing any date. Marks anything unverified as `TODO(team)` rather than
inventing it.

### Implementation agent
Writes the actual service code for one capability area, on a `story/<id>-<short-title>` branch,
matching the surrounding code style. Keeps the story's `QA Test` column honest: if the described
test does not pass, say so with the output.

## 6. Ground rules for all agents

- Course facts come from `docs/lectures/*.md` and `docs/syllabus.md` only.
- Deliverables in English; team chat can be in any language.
- No fabricated deadlines, grades, instructor statements or board state.
- Nothing is sent outward (email, Trello card, Google form) without a human saying go.
