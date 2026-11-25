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
  // Keep both treatments visible when a replacement occupies the outgoing block's exact slot.
  // In a partial overlap, the incoming block still draws on top.
  const placed = placeMeetings([...leaving, ...after], [])
  const slot = (p: Placed) => `${p.day}:${p.first}:${p.count}`
  const goneSlots = new Set<string>()
  const newSlots = new Set<string>()
  for (const p of placed) {
    const mark = marks.get(p.meeting)
    if (mark === 'gone') goneSlots.add(slot(p))
    else if (mark) newSlots.add(slot(p))
  }
  return placed.map((p) => {
    const mark = marks.get(p.meeting)
    const key = slot(p)
    if (mark === 'gone' && newSlots.has(key)) return { ...p, mark, previewLane: 0 }
    if (mark && mark !== 'gone' && goneSlots.has(key)) return { ...p, mark, previewLane: 1 }
    return { ...p, mark }
  })
}
