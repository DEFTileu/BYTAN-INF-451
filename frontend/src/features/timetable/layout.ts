import type { CSSProperties } from 'react'

import type { Conflict, Course, Meeting, Section, SectionKind, Variant, Weekday } from '@/api/types'
import { PERIOD_COUNT, periodSpan, toMinutes, WEEKDAY_LABEL } from '@/lib/periods'

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const
export const DAY_LONG: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
}
/** Desktop grid: a 40px period and a 6px break. */
export const ROW = 46
export const BREAK = 6
/** Phone grid: a 30px period and a 4px break. */
export const COMPACT_ROW = 34
export const COMPACT_BREAK = 4
export const GRID_HEIGHT = PERIOD_COUNT * ROW - BREAK

export const KIND_LABEL: Record<SectionKind, string> = {
  lecture: 'Lecture',
  practice: 'Practice',
  lab: 'Lab',
}
export const KIND_SHORT: Record<SectionKind, string> = {
  lecture: 'Lec',
  practice: 'Pr',
  lab: 'Lab',
}

/** A pin preview: the section that would be pinned, one that would move, one that would leave. */
export type PreviewMark = 'ghost' | 'moved' | 'gone'

export interface Placed {
  meeting: Meeting
  /** 0 = Monday. */
  day: number
  first: number
  count: number
  /** Overlaps a conflicting meeting: drawn at half width with the danger colours. */
  clash: boolean
  /** Which half a clashing meeting takes. */
  lane: 0 | 1
  /** Only set on a preview overlay; the block is then drawn marked and cannot be picked. */
  mark?: PreviewMark
  /** Outgoing and incoming preview blocks in the same slot share its width. */
  previewLane?: 0 | 1
}

/** Makes the meetings of a grid clickable; `selected` is the section id the caller is showing. */
export interface MeetingPick {
  onPick: (meeting: Meeting) => void
  canPick: (meeting: Meeting) => boolean
  selected: string | null
}

export function dayIndex(weekday: Weekday): number {
  return DAYS.indexOf(weekday as (typeof DAYS)[number])
}

export function letterAt(index: number): string {
  return String.fromCharCode(65 + index)
}

function overlaps(a0: string, a1: string, b0: string, b1: string): boolean {
  return toMinutes(a0) < toMinutes(b1) && toMinutes(b0) < toMinutes(a1)
}

/** A conflict names sections (or courses); a meeting clashes when it is named and overlaps the window. */
function isClash(m: Meeting, conflicts: Conflict[]): boolean {
  return conflicts.some(
    (c) =>
      c.weekday === m.weekday &&
      [m.section_id, m.course_code].some((id) => id === c.a || id === c.b) &&
      overlaps(c.start, c.end, m.start, m.end),
  )
}

/** Saturday meetings have no column in the week, so they are left out. */
export function placeMeetings(meetings: Meeting[], conflicts: Conflict[]): Placed[] {
  const placed: Placed[] = []
  for (const meeting of meetings) {
    const day = dayIndex(meeting.weekday)
    if (day < 0) continue
    const { first, count } = periodSpan(meeting.start, meeting.end)
    placed.push({ meeting, day, first, count, clash: isClash(meeting, conflicts), lane: 0 })
  }
  for (let day = 0; day < DAYS.length; day++) {
    placed
      .filter((p) => p.day === day && p.clash)
      .sort((a, b) => a.first - b.first)
      .forEach((p, i) => {
        p.lane = i % 2 === 0 ? 0 : 1
      })
  }
  return placed
}

/** Top and height from the period grid; `gap` is the break under each period. */
export function boxStyle(p: Placed, row: number, gap: number): CSSProperties {
  const lane = p.clash ? p.lane : p.previewLane
  return {
    top: `${p.first * row}px`,
    height: `${p.count * row - gap}px`,
    left: lane === 1 ? '50%' : '0%',
    width: lane === undefined ? '100%' : '50%',
  }
}

/** Placeholders for sections still being placed: the first free run of periods on each day. */
export function openSlots(
  placed: Placed[],
  count = 2,
): { day: number; first: number; count: number }[] {
  const slots: { day: number; first: number; count: number }[] = []
  for (let day = 0; day < DAYS.length; day++) {
    const busy = new Array<boolean>(PERIOD_COUNT).fill(false)
    for (const p of placed) {
      if (p.day !== day) continue
      for (let i = p.first; i < p.first + p.count && i < PERIOD_COUNT; i++) busy[i] = true
    }
    for (let first = 0; first + count <= PERIOD_COUNT; first++) {
      if (busy.slice(first, first + count).some(Boolean)) continue
      slots.push({ day, first, count })
      break
    }
  }
  return slots
}

export function meetingLabel(m: Meeting): string {
  return `${m.course_code} ${KIND_LABEL[m.kind].toLowerCase()}, ${DAY_LONG[m.weekday]} ${m.start}–${m.end}, room ${m.room}`
}

/** "08:30–10:20 · 2 × 50 min" for a two-period meeting, the plain range for one period. */
export function rangeText(m: Meeting, count: number): string {
  return `${m.start}–${m.end}${count > 1 ? ` · ${count} × 50 min` : ''}`
}

export function periodText(first: number, count: number): string {
  return count > 1 ? `P${first + 1}–${first + count}` : `P${first + 1}`
}

export function findSection(courses: Course[], id: string): Section | undefined {
  return courses.flatMap((c) => c.sections).find((s) => s.id === id)
}

/** The section's earliest meeting in the variant, as "Wed 13:30". */
export function firstSlot(variant: Variant, sectionId: string): string | null {
  const [first] = variant.meetings
    .filter((m) => m.section_id === sectionId && dayIndex(m.weekday) >= 0)
    .sort(
      (a, b) =>
        dayIndex(a.weekday) - dayIndex(b.weekday) || toMinutes(a.start) - toMinutes(b.start),
    )
  return first ? `${WEEKDAY_LABEL[first.weekday]} ${first.start}` : null
}

/** Today's column if it is a school day, Monday otherwise. */
export function todayIndex(now: Date = new Date()): number {
  const d = now.getDay()
  return d >= 1 && d <= 5 ? d - 1 : 0
}
