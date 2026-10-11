import type { ConflictRead, SectionRead } from '@/api/generated'
import { LiveWeekCalendar } from '@/features/schedule/LiveWeekCalendar'

export function LiveScheduleView({
  sections,
  conflicts = [],
  language,
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
  language?: string
}) {
  return <LiveWeekCalendar sections={sections} conflicts={conflicts} language={language} />
}
