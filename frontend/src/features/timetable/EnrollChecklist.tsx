import { useState } from 'react'

import type { Course, SavedPlan } from '@/api/types'
import { cn } from '@/lib/cn'

import { findSection, firstSlot } from './layout'

/** The saved variant's sections, ticked off as the student enrols on the SDU portal by hand. */
export function EnrollChecklist({ saved, courses }: { saved: SavedPlan; courses: Course[] }) {
  const [done, setDone] = useState<Set<string>>(() => new Set())
  const rows = saved.variant.section_ids.map((id) => ({
    id,
    when: firstSlot(saved.variant, id) ?? '—',
    seats: findSection(courses, id)?.seats_left ?? null,
  }))
  const toggle = (id: string) =>
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <section
      aria-label="Enroll checklist"
      className="anim-rise overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="flex items-center justify-between border-b border-line-2 px-4 py-3">
        <b className="font-semibold">Enroll in SDU yourself</b>
        <span className="text-xs text-fg-muted">
          {done.size} of {rows.length} done
        </span>
      </div>
      {rows.map((r) => (
        <label
          key={r.id}
          className="flex items-center gap-3 border-b border-muted px-4 py-2 text-[13px] last:border-b-0"
        >
          <input
            type="checkbox"
            checked={done.has(r.id)}
            onChange={() => toggle(r.id)}
            className="size-4 accent-accent"
          />
          <code className="w-24 font-mono">{r.id}</code>
          <span className="flex-1 text-fg-muted">{r.when}</span>
          <span
            className={cn(
              'text-xs',
              r.seats !== null && r.seats <= 1 ? 'font-semibold text-warning' : 'text-fg-muted',
            )}
          >
            {r.seats === null ? '—' : `${r.seats} ${r.seats === 1 ? 'seat' : 'seats'}`}
          </span>
        </label>
      ))}
    </section>
  )
}
