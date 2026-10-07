# Assistant section results

Follow-up to the section response in BYTAN-32 / PR #75. This extends the existing assistant
answer, using `SectionRow` from the course catalog. Selection actions and saved-plan behavior
are specified in [live-registration-canvas.md](live-registration-canvas.md).

The student needs to compare the instructor, meeting times, room and reported seats without
decoding a comma-separated list of section IDs.

## Presentation

- Group the returned `SectionRead` records by course, then by section kind. Use the API's order
  within each group and label N as Lecture, P as Practice, and L as Lab.
- Show the section number/kind, every meeting time and room, an explicit instructor label,
  and the API's `free_seats` and capacity. Never derive a seat count in the UI.
- Show the receipt timestamp once per course, with a short note that counts are a source
  snapshot. A zero free-seat snapshot reads "Reported full", not a promise of current status.
- Missing instructor, times, room or seat data are named explicitly. Capacity zero means
  unavailable seat data, not a full section.
- Remove the duplicate comma-separated ID paragraph when structured details exist. For an
  older or partial response, keep each unmatched ID on its own line and explain that its
  instructor, timetable and seat details were not returned.
- The contract provides no lecture/practice pairing identifiers. Grouping by kind does not
  claim a pairing or that a particular combination is eligible.

## States and accessibility

Default: read-only grouped rows. Loading and request errors remain owned by the existing chat,
including progress and Retry. Empty results remain owned by the grounded assistant reply.
Partial data uses the explicit missing-data text above. There are no added inputs, validation
rules or disabled actions. Narrow chat panes and mobile stack the existing row content; seat
counts stay on their own line below the desktop breakpoint and room text may wrap.

Each course is a named region. Rows and multiple meeting lines use real lists. Existing spoken
weekday/time/room descriptions are retained. Full snapshots use icon, text and color. There are
no new animations or focusable controls; existing chat live announcements remain unchanged.
