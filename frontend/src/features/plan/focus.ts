/** A place in the plan pane the chat can point at. */
export type PaneTarget =
  | { kind: 'timetable' }
  | { kind: 'prefs' }
  | { kind: 'checklist' }
  | { kind: 'course'; code: string }

const ANCHORS = {
  timetable: 'plan-timetable',
  prefs: 'plan-prefs',
  checklist: 'plan-checklist',
}

const anchorOf = (target: PaneTarget) =>
  target.kind === 'course' ? `plan-course-${target.code}` : ANCHORS[target.kind]

/**
 * Scrolls the pane to the target and moves focus to it when it can take it. A course that is not a
 * row of the pane (removed, folded away) falls back to the timetable, where its change shows.
 * False when the pane has not rendered the place yet.
 */
export function scrollPaneTo(target: PaneTarget): boolean {
  const el =
    document.getElementById(anchorOf(target)) ??
    (target.kind === 'course' ? document.getElementById(ANCHORS.timetable) : null)
  if (!el) return false
  // A row of the pane sits in the middle, as jumping to a course does; a section starts at the top.
  el.scrollIntoView({ block: target.kind === 'course' ? 'center' : 'start', behavior: 'smooth' })
  if (el.tabIndex >= 0) el.focus({ preventScroll: true })
  return true
}
