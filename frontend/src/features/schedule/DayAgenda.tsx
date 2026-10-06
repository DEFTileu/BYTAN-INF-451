import { useId } from 'react'

import { EventBlock } from '@/features/schedule/EventBlock'
import { DAYS, DAY_NAMES, type ScheduleSection } from '@/features/schedule/types'

/**
 * The narrow form of the week: only the days that have classes, in order, each a short list. Six
 * day columns need ~42rem, and a timetable reached by scrolling sideways is not accepted
 * (docs/design-system.md), so a narrow pane — a phone, or the split view beside an open sidebar —
 * reads the same sections top to bottom instead.
 */
export function DayAgenda({ sections }: { sections: ScheduleSection[] }) {
  const baseId = useId()

  return (
    <div className="grid grid-cols-1 gap-3 @min-[42rem]:grid-cols-2 @min-[72rem]:grid-cols-3">
      {DAYS.filter((day) => sections.some((section) => section.day === day)).map((day) => (
        // Named by its own heading, so a screen reader says the day once, not "Monday region,
        // heading Monday".
        <section key={day} aria-labelledby={`${baseId}-${day}`}>
          <h4
            id={`${baseId}-${day}`}
            className="mb-2 text-xs font-semibold text-[var(--color-fg-muted)]"
          >
            {DAY_NAMES[day]}
          </h4>
          <ul className="space-y-1.5">
            {sections
              .filter((section) => section.day === day)
              .sort((a, b) => a.slot - b.slot)
              .map((section) => (
                <EventBlock
                  key={section.id}
                  section={section}
                  layout="agenda"
                  style={{ animationDelay: `${sections.indexOf(section) * 45}ms` }}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
