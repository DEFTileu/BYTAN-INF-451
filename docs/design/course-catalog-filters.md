# Course catalog page with filters

Spec for user stories 4 ("see a list of all courses offered this semester") and 8 ("filter courses
by program, credits and weekday so I find relevant ones fast"). Worked without Jira. Product
surface: restrained and dense (`.claude/skills/design-system/SKILL.md`).

Route `/catalog`, signed-in only, opened from the workspace sidebar, the collapsed rail and the phone
drawer ("Course catalog"). Data: `GET /api/catalog` → `CatalogView` (`server/README.md`). The older
[course-catalog.md](course-catalog.md) describes the retired `/courses` page; its section-row
anatomy is reused here.

## 1. User goal

"Show me the courses of the semester I am planning, and let me narrow them to the ones that fit my week."

## 2. Primary action

Narrow the list: search by code or title, then filter by credits and by day. The page is read-only:
no section is selectable and nothing registers. Choosing sections stays in the planner.

## 3. What "offered this semester" means

Decided on the server (`server/bytan/domain/course_filter.py`), not in the page. "This semester" is
the semester the planner plans (`default_semester`), so the catalog and the planner never disagree:

- its open and registered study-plan rows, and the available options of its open elective slots,
  whether or not SDU has opened registration (before that they come without sections);
- next to them, whatever else the source lets the student take now: a row or slot of another
  semester it offers Choose on, and any course it lists sections for (a retake, for example);
- never a course the student has passed or is taking in another semester.

## 4. Filters

| Filter | Control | Values |
|---|---|---|
| Text | search field | substring of code or title, case-insensitive |
| Credits | select | the credit values the offered courses have |
| Day | select | the days on which at least one section meets, Monday first |
| Type | select | Mandatory / Elective |
| Department | select | only when the source has departments (demo data; SDU publishes none) |
| Elective group | select | the study-plan slot groups the electives belong to, when there are any |

- Every select starts at "All". Filters combine with AND. The choices come from the server
  (`CatalogView.filters`) and describe the whole offered list, so they do not shrink while filtering.
- **No program filter.** A course carries no program in our data; the list is already the study plan
  of the student's own program. The program name is shown above the title instead. Type,
  department and elective group are the nearest real fields; for an SDU account only type and
  elective group carry values.
- "Clear filters" appears in the bar once any filter is set, and again inside the no-match state.
  Clearing moves focus to the search field, because the pressed button may have disappeared.
- Filter state is local to the page. Nothing goes into the URL (`HANDOFF.md`: no query parameters
  in page URLs).

## 5. Information hierarchy

1. Back link to the planner, program name, page title, one-line subtitle. Email (demo) accounts get
   the same "Demo data" note the planner shows.
2. Filter bar.
3. Notices, when the list cannot show something (§6).
4. Result count: "11 courses", or "1 of 11 courses" while filtered.
5. Course cards, by code. Per card: code, title, type tag; `credits · department · semester`; then
   sections grouped Lectures → Practices → Labs, each row `01-N`, one line per meeting
   (`Mon 12:30–13:20 · H-101`), instructor, free seats (`35 of 120 free`).

Deliberately not on the card: eligibility and locked state, conflict markers, prerequisites. Those
belong to the planner, which knows what the student has selected.

## 6. States

| State | Render |
|---|---|
| Loading | four shimmer cards, `role="status"`, labelled "Loading courses" |
| Refetching after a filter change | the previous list stays (`aria-busy`), then swaps; no flash of skeleton |
| No match | dashed box, "No course matches these filters", hint, "Clear filters" button |
| Nothing to list | dashed box, "No courses to show yet"; no clear button |
| Elective options not listed yet | muted line with a clock icon: "Elective options are not listed yet. They appear here when registration opens." No retry: nothing failed |
| Elective options or sections failed to load | warning lines with icon and a "Try again" button; the list that did load stays |
| Error | danger box, `role="alert"`, the server's message, "Try again" |
| Course without sections | warning line "No sections are listed for this course right now." |
| Section full | danger line with icon and the word "Full" (never colour alone) |
| No seat data (`capacity` 0) | "Seats not announced" |
| No meeting time | "Time not announced" |

## 7. Responsive

- ≥ 1024px: cards in two columns, filters in one row that wraps.
- < 1024px: one column. < 640px: search on its own row, selects two per row, controls 44px high.
- No horizontal scroll at 375px; section rows stack seats under the instructor.

## 8. Accessibility

- The filter bar is a `search` landmark; every control has a visible `<label>`.
- Each card is an `article` named by its heading ("INF352 Enterprise Information Systems").
- The result count is a polite status, so a filter change is announced.
- Weekday abbreviations are `<abbr>` elements titled with the full name.
- The search field is 16px on phones, so iOS does not zoom on focus, and stops at the 100 characters
  the server accepts.

## 9. Languages

English, Russian and Kazakh strings for the page (`features/catalog/strings.ts`), chosen by the
account language. The sidebar link follows the chat strings, which exist in Russian and English.
