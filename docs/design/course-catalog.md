# Course catalog — sections on the card

> Retired as a page in BYTAN-80; the components under `features/courses` are kept for the assistant.

Spec for BYTAN-15 (user story #4). Extends the existing `/courses` page (`CoursesPage` →
`CourseList` → `CourseCard`); no new screen, no new route. Product surface — restrained and dense
(`.claude/skills/design-system/SKILL.md`).

Data: each item of `GET /courses` is a `CourseListItemRead` — the course plus `sections`, already
ordered **lecture (N), then practice (P), then lab (L), each by section number**
(`backend/app/schemas/catalog.py`). The frontend renders that order; it does not re-sort sections.

## 1. User goal

"I want to see every course offered this semester with when its lectures and practices meet and
whether there is still room, so I can tell which options are actually open to me."

## 2. Primary action

**Search the catalog** (the existing search field). Unchanged. The card itself is read-only in this
story: no section is selectable, no "add" control. Selecting sections belongs to the timetable
stories.

## 3. Information hierarchy

Inside one card, read in this order:

1. **Title**, then code, credits — what the course is and what it costs (unchanged header).
2. **Lecture sections**, then **Practice sections** — one row per section:
   section label → meeting times → free seats → instructor.
3. The no-sections warning, which *replaces* item 2 when `sections` is empty.

Deliberately not on the card: eligibility / locked state (story #5 area, different issue), conflict
markers (nothing is selected yet, so nothing can conflict), `enrolled` as its own figure (it is the
same fact as free seats, stated twice), section `id` (internal key), prerequisites.

Page subtitle changes, because sections are no longer behind a click:

> Everything offered this semester, with lecture and practice times and free seats.

## 4. Card anatomy

```text
┌───────────────────────────────────────────────────────────┐
│ INF271                                        [Mandatory] │  code (mono, muted) · kind badge
│ Databases                                                 │  title (h2)
│ Credits: 5   Department: Computer Science                 │  existing <dl>
│ ───────────────────────────────────────────────────────── │  1px --color-border divider
│ Lecture                                                   │  h3, text-sm, 600, fg-muted
│  01-N   Mon 09:00–10:50 · C-201         19 of 60 free     │
│         Wed 09:00–09:50 · C-201                           │
│         A. Serik                                          │
│  02-N   Tue 14:00–15:50 · C-201         48 of 60 free     │
│         A. Serik                                          │
│ Practice                                                  │
│  01-P   Thu 09:00–10:50 · B-115         12 of 30 free     │
│         D. Kanat                                          │
│  02-P   Fri 11:00–12:50 · B-115        [⊘ Full] 0 of 30   │
│         D. Kanat                                          │
└───────────────────────────────────────────────────────────┘
```

### Section row

Two-column row: a fixed-width label column (`w-12`, so time lines align across rows) and a content
column. Rows within a group separated by `gap-2`; groups by `gap-3`. No card, border or background
per row — the group heading is the only structure (no "card around every paragraph").

| Part | Render | Tokens |
|---|---|---|
| Section label | `{number}-{kind}`, e.g. `01-N`, `04-N`, `15-P` — SDU's own notation | `font-mono text-sm font-medium --color-fg` |
| Meeting line | one line per slot: `Mon 09:00–10:50 · C-201` via existing `formatSlot()` + ` · {room}` | `text-sm --color-fg`, `tabular-nums` |
| Room | appended after ` · ` when present; **omitted** (no separator) when `room` is null | same line |
| Free seats | `{free_seats} of {capacity} free`, right-aligned on the first line of the row | `text-sm tabular-nums --color-fg-muted` |
| Instructor | own line under the meeting lines when present; line omitted when null | `text-sm --color-fg-muted` |

- **Times** are `start`–`end` as returned, first five characters (`formatTime`). `end` is exclusive
  in the contract, which is exactly how a timetable prints an end time ("09:00–10:50"); it is shown
  unchanged, never adjusted by a minute. The dash is an en dash, as `formatSlot` already emits.
- **Weekdays** use the existing short labels (`Mon`…`Sat`) from `lib/time.ts`.
- **Multiple slots** each get their own line, in API order. They are never joined into one line
  with commas — a stacked column is how a student compares two sections' Wednesday.
- **Free seats come from `free_seats` verbatim.** The frontend never computes `capacity − enrolled`
  (same trust rule as earned credits in `student-profile.md`).

### Full section (`capacity > 0` and `free_seats <= 0`)

Seat text becomes `0 of 30 free` preceded by a `Badge tone="danger"` with icon `Ban` (lucide,
`size-3`, `aria-hidden`) and the word **Full**. Icon + word + colour — never colour alone. The row
is otherwise unchanged and **not** dimmed or struck through: times still matter (the student may
wait for a seat, or pick the other section), and reduced opacity would break the contrast floor.

### Seats not announced (`capacity == 0`)

`capacity` 0 means the source had no seat data (the fixture loader defaults a missing value to 0),
not a closed section. The seat text reads **Seats not announced** in `--color-fg-muted`, with no
Full badge and no `0 of 0`.

Danger tone because a full section is a wall, the same class as *locked*; it is not a conflict, so
no conflict border treatment.

### Low seats

`--color-warning` is defined for "low seats" in `docs/design-system.md`, but **no threshold exists**
anywhere in the design system or the domain. This story does **not** render a low-seat state. See
open question Q1. When a threshold is agreed it must come from the backend (a field such as
`seats_low: bool`), not a number in the frontend.

### Section with no slots

The meeting line reads **Time not announced** in `--color-fg-muted`. Seats and instructor still
render. Not a warning: the section exists and has seats; only its schedule is unknown.

### Group with no sections of one kind

If a course has lecture sections but no practice sections (or the reverse), the missing group still
renders its heading with one muted line: **No practice section listed** / **No lecture section
listed**. Informational, not a warning — see Q2 on whether single-kind courses are legitimate.

### Course with no sections (`sections: []`)

The course is **always listed** (acceptance criterion; the contract promises it). Below the divider,
in place of both groups:

- `Alert tone="warning"` — title **No sections available**; body:
  **No lecture or practice section is listed for this course this semester, so it cannot be placed
  in a timetable.**
- No action button: there is nothing the student can do from here, and a fake "Notify me" would be
  a promise the product does not make.
- The alert must not be a live region here (see §8): pass `announce={false}` (primitive change,
  §7).

## 5. States

| State | Behaviour and copy |
|---|---|
| default | Cards as in §4. |
| loading | Existing 4 skeletons, **taller** to match the new card: header block + divider + three `h-4` row skeletons per card (`Skeleton` ×n inside a `Card`), so the grid does not jump on arrival. `aria-busy` / "Loading courses" unchanged. |
| empty — no courses | Unchanged: "No courses are listed for this semester yet" / "The catalog is imported from the SDU portal. Once it is loaded, courses appear here." |
| empty — search miss | Unchanged: "No course matches “{search}”" + **Clear search**. |
| empty — course has no sections | Per-card warning, §4. Not a page-level empty state. |
| error | Unchanged: `Alert tone="danger"` "Could not load the course catalog", server message, **Try again** only when `ApiError.retryable`. |
| disabled | Nothing is interactive on the card, so nothing is disabled. Stated as a decision. |
| validation | Search is free text with no invalid value; no validation. |
| mobile / desktop | §6. |

## 6. Responsive behaviour

**375px (and down to 360px).** One column. The section row keeps its two columns (label `w-12` +
content); the seat text moves from the right of the first line to **its own line below the
meeting lines**, left-aligned, so a two-slot row does not squeeze times to wrap mid-range. Times
use `whitespace-nowrap` per slot line. No horizontal scroll. No new touch targets are introduced;
the search field is already `h-11` (44px).

**Desktop.** The grid stays **2 columns**, even though cards are now taller: side-by-side is how a
student compares two courses' meeting times, and a single column would stretch each card to ~60
characters of empty row. Two changes:

- Breakpoint moves from `sm` to **`md`** (768px). At 640px a half-width card is ~300px, too narrow
  for `01-N  Mon 09:00–10:50 · C-201  19 of 60 free` on one line.
- Add `items-start` to the grid so a short card (no sections) is not stretched to its tall
  neighbour's height with empty space.

From `md` up, seats sit right-aligned on the first line of the row as drawn in §4.

## 7. Component mapping

| Element | Component | Note |
|---|---|---|
| Card surface | `components/ui/Card` | existing |
| Kind badge, Full badge | `components/ui/Badge` (`info`/`neutral`, `danger` + `icon`) | existing |
| No-sections warning | `components/ui/Alert` `tone="warning"` | **small change:** add `announce?: boolean` (default `true`); when `false`, render without `role`. Justification: the primitive hard-codes `role="status"`, and 100 static in-card warnings must not be live regions (§8). No new component. |
| Weekday / time text | `lib/time.ts` `formatSlot`, `formatTime`, `formatWeekday` | existing; add `formatWeekdayLong()` (`monday` → `Monday`) for the screen-reader text, same map pattern |
| Section groups + rows | new `features/courses/SectionList.tsx` | feature component, not a primitive: it knows N/P and seats. Nothing in `components/` renders sections today. `CourseCard` stays the owner of the card and delegates the body to it. |
| Skeleton | `components/ui/Skeleton` | existing |
| Empty / error | `EmptyState`, `Alert`, `Button` in `CourseList` | unchanged |

Tokens only; no new colour. Divider is `border-t border-[var(--color-border)]`, spacing on the
`1,2,3,4,6` steps.

## 8. Accessibility

- **Headings.** The page has one `h1` and cards currently use `h3` — a skipped level. Card title
  becomes **`h2`**; the group headings "Lecture" and "Practice" are **`h3`**. A screen-reader user
  can then jump course to course by heading.
- **Markup.** Each group is a `<ul>` of sections, one `<li>` per section. Not a `<table>`: the
  mobile layout drops the column structure, and a 4-column table inside a half-width card is
  cramped. Meeting lines inside a section are a nested `<ul>` only when there are 2+ slots.
- **What one section reads as** (target announcement, via visually-hidden text; visible glyphs such
  as `Mon`, `·` and `–` are `aria-hidden` with an `sr-only` equivalent):

  > "Lecture section 01-N. Monday 09:00 to 10:50, room C-201. Wednesday 09:00 to 09:50, room
  > C-201. Instructor A. Serik. 19 of 60 seats free."

  Full section: "… Full. 0 of 30 seats free." Section without slots: "… Time not announced. …"
- **No-sections warning.** Static content in the card, **not** a live region — it is part of the
  initial render, and 100 `role="status"` regions would be re-announced on every search. The
  visually-hidden "Warning:" prefix the `Alert` already renders is kept, so it still reads as
  "Warning: No sections available. No lecture or practice section …".
- **Async result.** The page's existing `role="status"` ("{n} courses found") stays the only live
  region. No per-card announcement.
- **Colour.** Full = icon + "Full" + tone; mandatory/elective = word in the badge; no-sections =
  icon + title + tone. Nothing relies on colour alone.
- **Focus.** No new focusable elements; tab order is search → (Clear search / Try again when
  present). Cards are not focusable.
- **Motion.** None. Nothing on the card changes after load.

## 9. Final copy

| Where | String |
|---|---|
| Page subtitle | Everything offered this semester, with lecture and practice times and free seats. |
| Group heading | Lecture · Practice |
| Seats | {free_seats} of {capacity} free |
| Seats (sr-only) | {free_seats} of {capacity} seats free |
| Full badge | Full |
| Seats unknown | Seats not announced |
| Section without slots | Time not announced |
| Missing group | No lecture section listed · No practice section listed |
| No sections — title | No sections available |
| No sections — body | No lecture or practice section is listed for this course this semester, so it cannot be placed in a timetable. |
| Section sr-only prefix | Lecture section · Practice section |

All other strings (empty, error, search, loading) are unchanged from `CourseList.tsx`.

## 10. Open questions (product — not decided here)

1. **Low-seat threshold.** The design system names "low seats" as a warning but defines no number.
   Absolute (≤ 5), relative (≤ 10 %), or none? If adopted, the backend should send the verdict
   (a `seats_low` flag) so the rule lives in one place — that would be a separate backend issue.
2. **Single-kind courses.** Are there SDU courses with only a lecture or only a practice by design?
   If yes, "No practice section listed" is noise for them and the backend should say which kinds a
   course requires; if no, a missing kind should be a warning like the no-sections case.
3. **Over-enrolment.** *Resolved:* `Section.free_seats` is `max(0, capacity - enrolled)` in the
   domain model, so the API never sends a negative value; 0 renders as Full.
4. **Slot order within a section.** *Resolved for the list endpoint:* `GET /courses` sorts each
   section's `slots` Monday→Saturday, then by start time. `GET /courses/{code}` and the AI tool
   still return `sections_for` order — tracked as a follow-up, not part of BYTAN-15.
5. **Paging.** `useCourses` requests `limit: 100`; the issue defers paging. With sections inline,
   100 cards is a long page — confirm the synthetic and real catalogs stay under 100, or paging
   moves into scope.
6. **Freshness.** Seat counts change during registration; the card shows no "as of" time because
   the API sends none. If trust in seat numbers matters for the demo, a snapshot timestamp on
   `CourseListResponse` is a backend field that does not exist yet.
