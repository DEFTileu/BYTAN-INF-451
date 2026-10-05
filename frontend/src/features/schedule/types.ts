import type { CourseRead, SectionRead } from '@/api/generated'

/** Calendar view model: one record per returned meeting, including its exact times. */
export type ScheduleSection = {
  id: string
  sectionId: string
  course: string
  code: string
  teacher: string
  day: string
  start: string
  end: string
  room?: string | null
  sectionLabel: string
  kind: 'required' | 'elective'
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export type ScheduleDay = (typeof DAYS)[number]
export const DAY_NAMES: Record<ScheduleDay, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
}

export function dayLabel(weekday: string): string {
  const match = DAYS.find(
    (day) =>
      DAY_NAMES[day].toLowerCase() === weekday.toLowerCase() ||
      day.toLowerCase() === weekday.toLowerCase(),
  )
  return match ?? weekday
}

export function displayTime(value: string): string {
  return /^\d{2}:\d{2}:00(?:\.0+)?$/.test(value) ? value.slice(0, 5) : value
}

/** Minute-based placement is presentation; overlap and feasibility belong to the backend. */
export function timeMinutes(value: string): number {
  const [hours = 0, minutes = 0, seconds = 0] = value.split(':').map(Number)
  return hours * 60 + minutes + seconds / 60
}

export function timeRange(meeting: Pick<ScheduleSection, 'start' | 'end'>) {
  return `${displayTime(meeting.start)}–${displayTime(meeting.end)}`
}

export function sectionMeetings(section: SectionRead): string[] {
  return (section.slots ?? []).map(
    (slot) =>
      `${DAY_NAMES[dayLabel(slot.weekday) as ScheduleDay] ?? slot.weekday} ${timeRange(slot)}${slot.room ? ` · ${slot.room}` : ''}`,
  )
}

export function scheduleMeetings(
  sections: SectionRead[],
  courses: CourseRead[],
): ScheduleSection[] {
  return sections.flatMap((section) => {
    const course = courses.find((item) => item.code === section.course_code)
    return (section.slots ?? []).map((slot, index) => ({
      id: `${section.id}:${index}`,
      sectionId: section.id,
      code: section.course_code,
      course: course?.title ?? section.course_code,
      teacher: section.instructor ?? 'Instructor not provided',
      day: dayLabel(slot.weekday),
      start: slot.start,
      end: slot.end,
      room: slot.room,
      sectionLabel: `${section.kind} ${section.number}`,
      kind: course?.kind === 'mandatory' ? ('required' as const) : ('elective' as const),
    }))
  })
}

export function currentDay(now: Date = new Date()): ScheduleDay {
  return DAYS[(now.getDay() + 6) % 7] ?? 'Sun'
}
