# Chat-led registration prototype

## Goal

Let a student assemble their semester through one conversational flow while keeping their
resulting timetable visible at every step.

## Primary action

Choose the next required item: a section for a mandatory course, then one course from an
elective block.

## Desktop layout

The page deliberately uses a navbar-free, liquid-glass workspace based on the supplied split-pane
reference. Two large floating islands sit on a softly coloured background:

- **Registration assistant island (left):** a narrow conversational thread with grounded course
  choices and a persistent composer. It asks about mandatory courses first, then elective groups.
- **Semester schedule island (right):** the dominant canvas, with progress summaries, weekly grid,
  selected-section list and registration checklist.

There is no global application navigation on this focused workflow. Navigation can be restored as
a compact floating control once the wider information architecture is decided.

The assistant never declares eligibility or a conflict itself. In production, those badges and
messages will be rendered from the domain/API result. The prototype uses clearly labelled sample
data only.

## The history rail is 18rem (BYTAN-56)

The expanded rail is **18rem (288px)**, up from 220px. `RegistrationAssistantPage.css` owns it, in
`.registration-workspace`'s first column.

**Why 288px.** Two things wanted it wider, and they agree on the number.

- The rail has to *contain* the account menu it opens. At 220px it did not: the panel finished 81px
  past the rail's right edge, over the conversation. That is measured, and it is BYTAN-56's defect —
  the geometry is in `docs/design/account-menu.md`. The rail's usable interior is
  `288 − 1 border − 12 padding`, twice, = **262px**, which contains that spec's 16rem (256px) panel
  with 6px to spare.
- It is also the rail's own job. Interior width for a conversation title is
  `rail − 26 (border + padding) − 16 (px-2 on the row) − 24 (icon + gap)` = 222px at 18rem against
  154px at 220px — about 32 characters instead of 22, which is the difference between recognising a
  chat and hovering it for the `title`.

ChatGPT's rail, the reference the fix was asked against, is 260px. 288 is 28px wider because our
panel sits at a 13px inset inside a bordered island, where ChatGPT's rail has no inset to pay for.
18rem is also the width the navbar's panel already uses, so the workspace introduces no third
number.

### What it costs the conversation

`.registration-workspace` is `18rem` + 12px gap + the conversation island; inside that island
`canvas-open` is `minmax(340px, 0.85fr) minmax(0, 1.4fr)`. The page is inset 12px a side, so the
grid gets `viewport − 24`. The 0.85fr share of the island's interior is `× 0.85/2.25 = 0.3778`.

| Viewport | Island interior | Conversation | Schedule canvas |
|---|---|---|---|
| 1024px, rail 220 (before) | 766 | **340** (floored; 0.3778 × 766 = 289) | 426 |
| 1024px, rail 288 (now) | 698 | **340** (floored; 0.3778 × 698 = 264) | **358** |
| 1280px, rail 220 (before) | 1022 | 386 | 636 |
| 1280px, rail 288 (now) | 954 | **360** | **594** |

**The load-bearing rule holds, and the `minmax` is why.** At 1024px the conversation is already
pinned to its 340px floor today — the fr share has been below the floor since long before this
change — so the rail's extra 68px comes out of the **schedule canvas alone**: 426 → 358. At 1280px
the conversation is above its floor, so the 68px is split by ratio: −26 conversation, −42 canvas.
Neither pane disappears, and the pane that gives ground is the canvas, which is the one the page is
already willing to hide below 1024px.

Two consequences worth having written down rather than discovered:

- **The conversation leaves its floor later.** The fr share reaches 340px at an island interior of
  900px, which is a viewport of **1226px**, against 1158px before. Between those two widths the
  conversation is now at its floor where it used to breathe. Accepted: at its floor it is still
  340px, which is wider than the whole pane gets on a phone.
- **The canvas has no floor of its own** — it is `minmax(0, 1.4fr)`, so it compresses silently
  rather than the layout refusing. The budget this change was checked against is **320px**: a weekly
  grid needs a time gutter plus five day columns of ~52px. 358px at 1024px clears it. Do **not** turn
  that budget into a CSS `min` on the schedule pane: with both panes floored the grid would overflow
  the island instead of compressing, which trades a cramped canvas for a broken one. It is a number
  to re-check the next time the rail or the ratio moves, and it is recorded here for that.

The canvas's 1024px opening threshold is unaffected: `288 + 12 + 340 + 1 + 320 = 961`, so both
panes clear their budgets from a 985px viewport.

### Breakpoints this does not touch

- **The 68px collapsed rail** — unchanged. It is a width the student chose for the conversation's
  benefit; widening it would undo the control.
- **640–1023px, the icon rail** — unchanged. That media query forces 68px whatever `sidebarOpen`
  says, so the expanded width simply does not apply below 1024px, and nothing in the tablet layout
  moves.
- **<640px, the drawer** — unchanged. The island is `position: fixed` at `min(17rem, 100vw − 4rem)`,
  not a grid column, so it takes no width from the conversation and the rail's column value is
  overridden to `1fr`.

## States covered by the prototype

- Default: mandatory and elective choices are visible.
- Selection: a chosen section is reflected in the timetable and progress tracker.
- Conflict: a visible label identifies the pair of conflicting sections; it is not colour-only.
- Mobile: the timetable follows the conversation rather than becoming an unreadable horizontal
  grid.

Loading, API error and empty-catalog states belong to the real data integration and should use the
existing skeleton and error patterns.

## Accessibility notes

- Buttons express each selection in text and have an explicit selected state.
- The weekly canvas is paired with a semantic timetable list.
- A live region announces selection changes.
- Status uses text, icon and colour together.
