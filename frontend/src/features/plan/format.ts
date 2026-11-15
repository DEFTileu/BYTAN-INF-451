import type {
  AlternativeRef,
  ChecklistRow,
  Meeting,
  PlanIssue,
  PlanOp,
  PlanPreferences,
  Relaxation,
  RepairProposal,
  SectionKind,
  Term,
  Unplaced,
  Weekday,
} from '@/api/types'
import { dayIndex } from '@/features/timetable/layout'

import type { Strings } from './strings'
import type { PlanCourseX, PlanViewX } from './types'

export function termLabel(term: Term, t: Strings): string {
  return t.term.label(t.term.seasons[term.season] ?? term.season, term.year, term.semester)
}

export function minutesAgo(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000))
}

export const creditsOver = (view: PlanViewX) => Math.max(0, view.credits - view.credit_limit)

export function splitIssues(issues: PlanIssue[]) {
  return {
    blocking: issues.filter((i) => i.severity === 'blocking'),
    warnings: issues.filter((i) => i.severity === 'warning'),
  }
}

/** Server order is the contract; this only guards it: registered rows last, fewest seats first. */
export function checklistOrder(rows: ChecklistRow[]): ChecklistRow[] {
  const rank = (r: ChecklistRow) => (r.registered ? 2 : r.seats_left === null ? 1 : 0)
  return rows
    .map((row, i) => ({ row, i }))
    .sort(
      (a, b) =>
        rank(a.row) - rank(b.row) || (a.row.seats_left ?? 0) - (b.row.seats_left ?? 0) || a.i - b.i,
    )
    .map(({ row }) => row)
}

export interface RepairChange {
  from: string
  to: string[]
  /** null: not full or gone itself, it changes because a bundle or its neighbour does. */
  reason: 'full' | 'gone' | null
  kind: SectionKind | null
}

/** Every section the proposal touches: the replaced ones, and any dropped without a replacement. */
export function repairChanges(p: RepairProposal): RepairChange[] {
  const changes: RepairChange[] = Object.entries(p.replaced).map(([from, to]) => ({
    from,
    to,
    reason: p.reasons[from] ?? null,
    kind: p.kinds[from] ?? null,
  }))
  for (const id of p.base_section_ids) {
    if (!p.section_ids.includes(id) && !(id in p.replaced)) {
      changes.push({ from: id, to: [], reason: p.reasons[id] ?? null, kind: p.kinds[id] ?? null })
    }
  }
  return changes
}

export function relaxOp(prefs: PlanPreferences, r: Relaxation): PlanOp {
  switch (r.kind) {
    case 'free_day':
      return {
        op: 'set_preferences',
        free_days: prefs.free_days.map((f) => (f.day === r.ref ? { ...f, hard: false } : f)),
      }
    case 'earliest_start':
      return {
        op: 'set_preferences',
        earliest_start: { time: prefs.earliest_start?.time ?? r.ref, hard: false },
      }
    case 'latest_end':
      return {
        op: 'set_preferences',
        latest_end: { time: prefs.latest_end?.time ?? r.ref, hard: false },
      }
    case 'avoid_instructor':
      return {
        op: 'set_preferences',
        avoid_instructors: prefs.avoid_instructors.filter((n) => n !== r.ref),
      }
    case 'pin':
      return { op: 'unpin', section_id: r.ref }
  }
}

/** The plan's unplaced courses; diagnostics fill in any the plan did not list. */
export function unplacedCourses(view: PlanViewX): Unplaced[] {
  const listed = new Set(view.unplaced.map((u) => u.code))
  return [
    ...view.unplaced,
    ...(view.diagnostics?.no_choice ?? []).filter((u) => !listed.has(u.code)),
  ]
}

export function courseTitle(view: PlanViewX, code: string): string | null {
  return (
    view.courses.find((c) => c.code === code)?.title ??
    view.candidates.find((c) => c.code === code)?.title ??
    null
  )
}

export function meetingsOf(view: PlanViewX, courseCode: string): Meeting[] {
  return (view.timetable?.meetings ?? []).filter((m) => m.course_code === courseCode)
}

/** "INF351-01N · пн 10:30": one entry per section, at its earliest meeting. */
export function sectionTimes(meetings: Meeting[], t: Strings): string[] {
  const first = new Map<string, Meeting>()
  for (const m of [...meetings].sort(
    (a, b) => dayIndex(a.weekday) - dayIndex(b.weekday) || a.start.localeCompare(b.start),
  )) {
    if (!first.has(m.section_id)) first.set(m.section_id, m)
  }
  return [...first.values()].map((m) => `${m.section_id} · ${t.days.short[m.weekday]} ${m.start}`)
}

export interface CourseGroups {
  required: PlanCourseX[]
  registered: PlanCourseX[]
  added: PlanCourseX[]
}

export function groupCourses(courses: PlanCourseX[]): CourseGroups {
  const groups: CourseGroups = { required: [], registered: [], added: [] }
  for (const c of courses) {
    if (c.source === 'slot') continue
    if (c.source === 'registered' || c.status === 'registered') groups.registered.push(c)
    else if (c.source === 'mandatory') groups.required.push(c)
    else groups.added.push(c)
  }
  return groups
}

/** Sections a variant adds to and removes from the current timetable, for a one-line comparison. */
export function variantDiff(current: string[], alt: AlternativeRef) {
  return {
    added: alt.section_ids.filter((id) => !current.includes(id)),
    removed: current.filter((id) => !alt.section_ids.includes(id)),
  }
}

/** Server filter tokens look like `free_day:fri`; unknown tokens pass through unchanged. */
export function filterLabel(token: string, t: Strings): string {
  const at = token.indexOf(':')
  const kind = at < 0 ? token : token.slice(0, at)
  const ref = at < 0 ? '' : token.slice(at + 1)
  switch (kind) {
    case 'free_day':
      return t.filter.free_day(t.days.short[ref as Weekday] ?? ref)
    case 'earliest_start':
      return t.filter.earliest_start(ref)
    case 'latest_end':
      return t.filter.latest_end(ref)
    case 'avoid_instructor':
      return t.filter.avoid_instructor(ref)
    case 'pin':
      return t.filter.pin(ref)
    default:
      return token
  }
}

export function jumpToCourse(code: string) {
  const el = document.getElementById(`plan-course-${code}`)
  el?.scrollIntoView({ block: 'center' })
  el?.focus()
}

/** Server labels are `fewest_gaps`, `free_day:fri` and so on: codes the UI words in its own language. */
export function labelText(label: string, t: Strings): string {
  if (label.startsWith('free_day:')) {
    return t.days.free[label.slice('free_day:'.length) as Weekday] ?? label
  }
  return t.alternatives.labels[label] ?? label
}
