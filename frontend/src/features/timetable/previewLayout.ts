import type { Meeting } from '@/api/types'

import { placeMeetings, type Placed, type PreviewMark } from './layout'

/**
 * The timetable the server says pinning would give, laid over the current one: the pinned section
 * is a ghost, every other section that is new moves, a section that would leave is shown where it
 * is now. Sections in both stay as they are. Which sections those are is the server's answer.
 */
export function placePreview(current: Meeting[], after: Meeting[], pinned: string): Placed[] {
  const now = new Set(current.map((m) => m.section_id))
  const next = new Set(after.map((m) => m.section_id))
  const marks = new Map<Meeting, PreviewMark>()
  const leaving = current.filter((m) => !next.has(m.section_id))
  for (const m of leaving) marks.set(m, 'gone')
  for (const m of after) {
    if (now.has(m.section_id)) continue
    marks.set(m, m.section_id === pinned ? 'ghost' : 'moved')
  }
  // What leaves goes first, so the new block is drawn over the old one when they overlap.
  const placed = placeMeetings([...leaving, ...after], [])
  return placed.map((p) => ({ ...p, mark: marks.get(p.meeting) }))
}
