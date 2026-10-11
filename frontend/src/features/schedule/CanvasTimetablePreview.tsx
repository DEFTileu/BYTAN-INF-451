import { useState, type ReactNode } from 'react'
import type { BuildTimetableResponse } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { DownloadScheduleButton } from './DownloadScheduleButton'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'

export function CanvasTimetablePreview({
  result,
  language,
  notices,
  downloadNotes = [],
}: {
  result: BuildTimetableResponse
  language?: string
  notices?: ReactNode
  downloadNotes?: string[]
}) {
  const [selected, setSelected] = useState(0)
  const timetables = result.timetables ?? []
  const index = selected < timetables.length ? selected : 0
  const timetable = timetables[index]
  if (!timetable) return null
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Choose timetable variant" className="flex flex-wrap gap-2">
          {timetables.map((_, i) => (
            <Button
              key={i}
              variant={index === i ? 'primary' : 'secondary'}
              aria-pressed={index === i}
              onClick={() => setSelected(i)}
            >
              Variant {i + 1}
            </Button>
          ))}
        </div>
        <DownloadScheduleButton
          sections={timetable.sections}
          notes={downloadNotes}
          title={`BYTAN · Variant ${index + 1}`}
          language={language}
        />
      </div>
      <div aria-live="polite" className="sr-only">
        Preview · Variant {index + 1}
      </div>
      <LiveScheduleView sections={timetable.sections} language={language} />
      <ul className="text-xs">
        {timetable.scores?.map((score, i) => (
          <li key={i}>{score.detail}</li>
        ))}
      </ul>
      {notices}
    </div>
  )
}
