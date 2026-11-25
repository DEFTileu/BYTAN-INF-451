import type { IssueCode, Meeting, PlanOpsResult, PlanView, TimetableMetrics } from '@/api/types'

import { opResultText } from './format'
import type { Strings } from './strings'

/** What the plan could gain that the student has to know about before pinning; the server words a full section by whether it is pinned. */
const PROBLEM_ISSUES: IssueCode[][] = [['timetable_conflict'], ['section_full', 'pinned_full']]

export interface PinReading {
  /** Why the pin cannot be taken: the server refused it, or the plan would break. Empty when it can. */
  problems: string[]
  /** "окон: 1 · 10:30–15:20" now and after; null when there is no timetable. */
  now: string | null
  after: string | null
  /** The sections that would move, appear or leave, in words. */
  changes: string[]
  /** The pin changes nothing in the timetable. */
  unchanged: boolean
}

interface Group {
  first: Meeting
  meetings: Meeting[]
}

function bySection(meetings: Meeting[]): Map<string, Group> {
  const sections = new Map<string, Group>()
  for (const m of meetings) {
    const group = sections.get(m.section_id)
    if (group) group.meetings.push(m)
    else sections.set(m.section_id, { first: m, meetings: [m] })
  }
  return sections
}

const whenText = (meetings: Meeting[], t: Strings) =>
  meetings.map((m) => `${t.days.short[m.weekday]} ${m.start}`).join(', ')

/** The server's two timetables set side by side: nothing here decides, it only words the difference. */
function changesOf(now: Meeting[], after: Meeting[], t: Strings): string[] {
  const before = bySection(now)
  const next = bySection(after)
  const leaving = [...before].filter(([id]) => !next.has(id)).map(([, g]) => g)
  const arriving = [...next].filter(([id]) => !before.has(id)).map(([, g]) => g)
  const p = t.pin.previewResult
  const lines: string[] = []
  for (const { first, meetings } of arriving) {
    const { course_code, kind } = first
    const at = leaving.findIndex(
      (g) => g.first.course_code === course_code && g.first.kind === kind,
    )
    const [gone] = at < 0 ? [] : leaving.splice(at, 1)
    const to = whenText(meetings, t)
    lines.push(
      gone
        ? p.moved(course_code, t.kind[kind], whenText(gone.meetings, t), to)
        : p.added(course_code, t.kind[kind], to),
    )
  }
  for (const { first, meetings } of leaving) {
    lines.push(p.removed(first.course_code, t.kind[first.kind], whenText(meetings, t)))
  }
  return lines
}

/** Words for what `POST /api/plan/preview` answered about pinning one section, against the plan now. */
export function readPinPreview(
  view: PlanView,
  result: PlanOpsResult,
  sectionId: string,
  t: Strings,
): PinReading {
  const p = t.pin.previewResult
  const op = result.results.find((r) => r.ref === sectionId) ?? result.results[0]
  const now = view.timetable
  const after = result.view.timetable
  const problems: string[] = []
  if (op?.status === 'rejected') {
    problems.push(opResultText(op, t))
  } else {
    // A pin rebuilds the timetable and a ref names one side of a clash or one full section: compare how many there are, not which.
    for (const codes of PROBLEM_ISSUES) {
      const of = (v: PlanView) => v.issues.filter((i) => codes.includes(i.code))
      if (of(result.view).length > of(view).length)
        problems.push(
          ...of(result.view).map((i) => `${t.issue[i.code]}${i.ref ? `: ${i.ref}` : ''}`),
        )
    }
    const placed = new Set(view.unplaced.map((u) => u.code))
    for (const u of result.view.unplaced) {
      if (!placed.has(u.code))
        problems.push(p.unplaced(u.code, t.timetable.unplacedReason[u.reason]))
    }
    if (!after) problems.push(p.noTimetable)
  }
  const changes = now && after ? changesOf(now.meetings, after.meetings, t) : []
  const summary = (m: TimetableMetrics) =>
    t.timetable.summary(m.gaps, m.earliest_start, m.latest_end)
  return {
    problems,
    now: now ? summary(now.metrics) : null,
    after: after ? summary(after.metrics) : null,
    changes,
    unchanged:
      problems.length === 0 && changes.length === 0 && !!now?.section_ids.includes(sectionId),
  }
}
