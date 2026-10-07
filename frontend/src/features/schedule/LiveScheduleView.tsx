import { useState } from 'react'
import type { ConflictRead, SectionRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { LiveWeekCalendar } from '@/features/schedule/LiveWeekCalendar'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'

export function LiveScheduleView({
  sections,
  conflicts = [],
  language,
}: {
  sections: SectionRead[]
  conflicts?: ConflictRead[]
  language?: string
}) {
  const [view, setView] = useState<'table' | 'list'>('table')
  const copy = scheduleCopy(language)
  return (
    <div className="space-y-3">
      <div role="group" aria-label={copy.view} className="flex gap-2">
        <Button
          variant={view === 'table' ? 'primary' : 'secondary'}
          aria-pressed={view === 'table'}
          onClick={() => setView('table')}
        >
          {copy.table}
        </Button>
        <Button
          variant={view === 'list' ? 'primary' : 'secondary'}
          aria-pressed={view === 'list'}
          onClick={() => setView('list')}
        >
          {copy.list}
        </Button>
      </div>
      {view === 'table' ? (
        <LiveWeekCalendar sections={sections} conflicts={conflicts} language={language} />
      ) : (
        <LiveMeetings sections={sections} conflicts={conflicts} />
      )}
    </div>
  )
}
