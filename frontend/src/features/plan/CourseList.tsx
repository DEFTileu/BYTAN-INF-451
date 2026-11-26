import type { ReactNode } from 'react'

import { toneOf, toneVars } from '@/lib/tone'
import { cn } from '@/lib/cn'

import { usePlan } from './PlanContext'

/** One bordered list whose rows are told apart by hairlines, not by a card each. */
export function CourseList({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="m-0 flex list-none flex-col divide-y divide-line-2 overflow-hidden rounded-xl border border-line bg-surface p-0"
    >
      {children}
    </ul>
  )
}

/** The course's colour in the timetable; a dashed ring when the slot has no course yet. */
export function CourseDot({ code, accent = false }: { code: string | null; accent?: boolean }) {
  const { view } = usePlan()
  if (code === null) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'size-2 shrink-0 rounded-full border-[1.5px] border-dashed',
          accent ? 'border-accent-soft' : 'border-line-strong',
        )}
      />
    )
  }
  const plan = view.courses.map((c) => c.code)
  return (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full"
      style={{ background: toneVars(toneOf(code, plan)).stripe }}
    />
  )
}

export const ROW = 'flex items-center gap-2.5 px-3 py-1.5 min-h-12'
