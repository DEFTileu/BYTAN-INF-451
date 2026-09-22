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
