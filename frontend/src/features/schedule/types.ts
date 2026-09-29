/**
 * One section as the schedule canvas draws it. The assistant prototype's own shape (BYTAN-30);
 * when the timetable builder's API lands, this is where its sections are mapped in.
 */
export type ScheduleSection = {
  id: string
  course: string
  code: string
  teacher: string
  day: ScheduleDay
  /** Whole hours, 24h clock. */
  start: number
  end: number
  kind: 'required' | 'elective'
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const
export type ScheduleDay = (typeof DAYS)[number]

export const DAY_NAMES: Record<ScheduleDay, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
}

/** "10:00–12:00" — formatting a returned time for display, not deciding anything about it. */
export function timeRange(section: Pick<ScheduleSection, 'start' | 'end'>) {
  return `${section.start}:00–${section.end}:00`
}
