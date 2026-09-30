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
  /** First SDU slot, 0-based: slot 0 is 08:30–09:20. */
  slot: number
  /** How many consecutive slots the section occupies. */
  slots: number
  kind: 'required' | 'elective'
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export type ScheduleDay = (typeof DAYS)[number]

export const DAY_NAMES: Record<ScheduleDay, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
}

/** SDU's day: slot n starts at 08:30 + n hours and lasts 50 minutes; the 15th ends at 23:20. */
export const SLOT_COUNT = 15
/** The grid never shows fewer than slots 0-8, 08:30-17:20. */
export const MIN_LAST_SLOT = 8

const FIRST_SLOT_START = 8 * 60 + 30
const SLOT_MINUTES = 50

function clock(minutes: number) {
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0')
  const mm = String(minutes % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

export function slotStart(slot: number) {
  return clock(FIRST_SLOT_START + slot * 60)
}

export function slotEnd(slot: number) {
  return clock(FIRST_SLOT_START + slot * 60 + SLOT_MINUTES)
}

/** "08:30–10:20" — formatting a returned time for display, not deciding anything about it. */
export function timeRange(section: Pick<ScheduleSection, 'slot' | 'slots'>) {
  return `${slotStart(section.slot)}–${slotEnd(section.slot + section.slots - 1)}`
}

/** Today's column, or null on Sunday, which has none. */
export function currentDay(now: Date = new Date()): ScheduleDay | null {
  return DAYS[now.getDay() - 1] ?? null
}
