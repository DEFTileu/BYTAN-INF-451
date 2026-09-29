import { EventBlock } from '@/features/schedule/EventBlock'
import { DAYS, DAY_NAMES, type ScheduleSection } from '@/features/schedule/types'

/**
 * The phone form of the week: only the days that have classes, in order, each a short list. Five
 * day columns need ~32rem, and a timetable reached by scrolling sideways is not accepted
 * (docs/design-system.md), so below `sm` the same sections read top to bottom instead.
 */
export function DayAgenda({ sections }: { sections: ScheduleSection[] }) {
  return (
    <div className="space-y-4">
      {DAYS.filter((day) => sections.some((section) => section.day === day)).map((day) => (
        <section key={day} aria-label={DAY_NAMES[day]}>
          <h4 className="mb-2 text-xs font-medium text-[var(--color-fg-muted)]">
            {DAY_NAMES[day]}
          </h4>
          <ul className="space-y-1.5">
            {sections
              .filter((section) => section.day === day)
              .sort((a, b) => a.start - b.start)
              .map((section) => (
                <EventBlock
                  key={section.id}
                  section={section}
                  style={{ animationDelay: `${sections.indexOf(section) * 45}ms` }}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
