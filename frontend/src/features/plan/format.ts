import type {
  AlternativeRef,
  ChecklistRow,
  InterestTag,
  LastStep,
  OpResult,
  PlanCourse,
  PlanIssue,
  PlanOp,
  PlanPreferences,
  PlanView,
  ReasonCode,
  Relaxation,
  RepairProposal,
  Section,
  SectionKind,
  Signal,
  StepItem,
  Term,
  Unplaced,
  Weekday,
} from '@/api/types'
import { dayIndex } from '@/features/timetable/layout'

import type { Strings } from './strings'

export function termLabel(term: Term, t: Strings): string {
  return t.term.label(t.term.seasons[term.season] ?? term.season, term.year, term.semester)
}

export function minutesAgo(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60000))
}

/** What the credits bar spans. Only the display uses it: the server's rule is the account's guide, not a cap. */
export const CREDIT_BAR_MAX = 41

export function splitIssues(issues: PlanIssue[]) {
  return {
    blocking: issues.filter((i) => i.severity === 'blocking'),
    warnings: issues.filter((i) => i.severity === 'warning'),
  }
}

/** Server order is the contract; this only guards it: vanished sections first, then fewest seats, registered last. */
export function checklistOrder(rows: ChecklistRow[]): ChecklistRow[] {
  const rank = (r: ChecklistRow) => (r.registered ? 3 : r.gone ? 0 : r.seats_left === null ? 2 : 1)
  return rows
    .map((row, i) => ({ row, i }))
    .sort(
      (a, b) =>
        rank(a.row) - rank(b.row) || (a.row.seats_left ?? 0) - (b.row.seats_left ?? 0) || a.i - b.i,
    )
    .map(({ row }) => row)
}

export interface ChecklistGroup {
  code: string
  rows: ChecklistRow[]
  /** Fewest seats among the sections still to register; null when none has a known count. */
  seats: number | null
  gone: boolean
  registered: boolean
}

/** A course's sections together, in the order its riskiest row has in `rows`. */
export function checklistGroups(rows: ChecklistRow[]): ChecklistGroup[] {
  const groups = new Map<string, ChecklistGroup>()
  for (const row of rows) {
    const g = groups.get(row.course_code) ?? {
      code: row.course_code,
      rows: [],
      seats: null,
      gone: false,
      registered: true,
    }
    g.rows.push(row)
    if (!row.registered) {
      g.registered = false
      if (row.gone) g.gone = true
      else if (row.seats_left !== null) g.seats = Math.min(g.seats ?? Infinity, row.seats_left)
    }
    groups.set(row.course_code, g)
  }
  return [...groups.values()]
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
    case 'day_window':
      return {
        op: 'set_preferences',
        day_windows: prefs.day_windows.map((w) => (w.day === r.ref ? { ...w, hard: false } : w)),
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
export function unplacedCourses(view: PlanView): Unplaced[] {
  const listed = new Set(view.unplaced.map((u) => u.code))
  return [
    ...view.unplaced,
    ...(view.diagnostics?.no_choice ?? []).filter((u) => !listed.has(u.code)),
  ]
}

/** The plan names courses it holds in `courses`, `candidates` and `excluded`; a prerequisite may be in none. */
export function courseTitle(view: PlanView, code: string): string | null {
  return (
    view.courses.find((c) => c.code === code)?.title ??
    view.candidates.find((c) => c.code === code)?.title ??
    view.excluded.find((c) => c.code === code)?.title ??
    null
  )
}

/** "INF351-01N · пн 10:30": each registered section, at its earliest meeting when the timetable has one. */
export function registeredSections(view: PlanView, code: string, t: Strings): string[] {
  const meetings = [...(view.timetable?.meetings ?? [])].sort(
    (a, b) => dayIndex(a.weekday) - dayIndex(b.weekday) || a.start.localeCompare(b.start),
  )
  return (view.registered[code] ?? []).map((id) => {
    const first = meetings.find((m) => m.section_id === id)
    return first ? `${id} · ${t.days.short[first.weekday]} ${first.start}` : id
  })
}

export interface CourseGroups {
  required: PlanCourse[]
  registered: PlanCourse[]
  added: PlanCourse[]
}

export function groupCourses(courses: PlanCourse[]): CourseGroups {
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

/** Server filter tokens look like `free_day:fri` or `day_window:mon`; unknown tokens pass through unchanged. */
export function filterLabel(token: string, t: Strings): string {
  const at = token.indexOf(':')
  const kind = at < 0 ? token : token.slice(0, at)
  const ref = at < 0 ? '' : token.slice(at + 1)
  switch (kind) {
    case 'free_day':
      return t.filter.free_day(t.days.short[ref as Weekday] ?? ref)
    case 'day_window':
      return t.filter.day_window(t.days.short[ref as Weekday] ?? ref)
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

/** Server reasons come as a code and its values; the English text is only for a code this build does not know. */
export function reasonText(
  x: { reason: string; reason_code: ReasonCode; params: Record<string, string> },
  t: Strings,
): string {
  const build: ((p: Record<string, string>) => string) | undefined = t.reason[x.reason_code]
  return build ? build(x.params) : x.reason
}

export function opResultText(r: OpResult, t: Strings): string {
  const build: ((p: Record<string, string>) => string) | undefined = r.reason
    ? t.opReason[r.reason]
    : undefined
  return build ? build(r.params) : r.message
}

/** "интерес · ИИ и ML": the signal's name, then the tag or course it is about. */
export function signalText(s: Signal, t: Strings): string {
  const about =
    s.name === 'interest'
      ? (t.prefs.interests[s.params.tag as InterestTag] ?? s.params.tag)
      : s.name === 'unlocks'
        ? s.params.course
        : undefined
  return about ? `${t.slot.signals[s.name]} · ${about}` : t.slot.signals[s.name]
}

/** One change of a step in words, or null for a code this build does not know. */
export function stepItemText(item: StepItem, t: Strings): string | null {
  const build: ((p: Record<string, string>) => string) | undefined = t.undo.items[item.code]
  return build?.(item.params) || null
}

const STEP_SUBJECTS_SHOWN = 3

/** "INF271 Operating Systems": the courses a step touched; empty for a step about no course (preferences, a slot). */
export function stepSubjectsText(step: LastStep, view: PlanView, t: Strings): string {
  const codes = step.items.flatMap(({ params }) => {
    // A pin names only a section, and a section id starts with its course code.
    const code = params.code ?? params.section?.split('-')[0]
    return code ? [code] : []
  })
  // The code goes first so it survives when the button truncates a long title.
  const names = [...new Set(codes)].map((code) =>
    [code, courseTitle(view, code)].filter(Boolean).join(' '),
  )
  const shown = names.slice(0, STEP_SUBJECTS_SHOWN).join(', ')
  const hidden = names.length - STEP_SUBJECTS_SHOWN
  return hidden > 0 ? `${shown}, ${t.undo.more(hidden)}` : shown
}

/** "пн 10:30–12:20, ср 13:30–15:20": when a section meets. */
export function sectionTimes(section: Pick<Section, 'slots'>, t: Strings): string {
  return section.slots.map((s) => `${t.days.short[s.weekday]} ${s.start}–${s.end}`).join(', ')
}

/** "INF351-01N · лекция · пн 10:30–12:20 · аудитория C-201 · Prof. S. Aigerim". */
export function sectionText(section: Section, t: Strings): string {
  const rooms = [...new Set(section.slots.map((s) => s.room))].join(', ')
  return [
    section.id,
    t.kind[section.kind],
    sectionTimes(section, t),
    rooms && t.checklist.room(rooms),
    section.instructor,
  ]
    .filter(Boolean)
    .join(' · ')
}
