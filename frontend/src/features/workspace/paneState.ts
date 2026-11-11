import type { Card, Course, Message, Variant } from '@/api/types'
import type { TimetableStatus } from '@/features/timetable/types'

export interface PaneInputs {
  building: boolean
  conflicts: number
  missingData: boolean
  variants: number
}

/** Which state the timetable pane shows. Order matters: a running build beats a stale conflict. */
export function paneStatus({
  building,
  conflicts,
  missingData,
  variants,
}: PaneInputs): TimetableStatus {
  if (building) return 'building'
  if (conflicts > 0) return 'conflict'
  if (missingData) return 'missing_data'
  if (variants === 0) return 'empty'
  return 'ready'
}

/** Credits of the given courses, read from the catalog. Unknown codes count as 0. */
export function creditsOf(codes: Iterable<string>, courses: Course[]): number {
  const wanted = new Set(codes)
  return courses.reduce((sum, c) => (wanted.has(c.code) ? sum + c.credits : sum), 0)
}

export const variantCodes = (variant: Variant) =>
  new Set(variant.meetings.map((m) => m.course_code))

/** Cards on screen: the live turn's while it streams, else the last assistant message's. */
export function latestCards(messages: Message[], liveCards: Card[] | null): Card[] {
  if (liveCards) return liveCards
  return [...messages].reverse().find((m) => m.role === 'assistant')?.cards ?? []
}
