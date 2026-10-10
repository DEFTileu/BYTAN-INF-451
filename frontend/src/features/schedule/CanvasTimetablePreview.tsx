import { useState, type ReactNode } from 'react'
import type { BuildTimetableResponse, PreferencesRequest, TimetableRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'

export function CanvasTimetablePreview({
  result,
  onApply,
  busy,
  preferences,
  language,
  notices,
}: {
  result: BuildTimetableResponse
  onApply: (timetable: TimetableRead, preferences?: PreferencesRequest) => void
  busy?: boolean
  preferences?: PreferencesRequest
  language?: string
  notices?: ReactNode
}) {
  const [selected, setSelected] = useState(0)
  const timetables = result.timetables ?? []
  const index = selected < timetables.length ? selected : 0
  const timetable = timetables[index]
  if (!timetable) return null
  return (
    <div className="space-y-3">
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
      <div aria-live="polite" className="text-sm font-medium">
        Preview · Variant {index + 1}
      </div>
      <LiveScheduleView sections={timetable.sections} language={language} />
      <ul className="text-xs">
        {timetable.scores?.map((score, i) => (
          <li key={i}>{score.detail}</li>
        ))}
      </ul>
      {notices}
      <p className="text-xs text-[var(--color-fg-muted)]">
        Applying a variant replaces all sections in your BYTAN plan. It does not register you in
        SDU.
      </p>
      <Button
        className="w-full sm:w-auto"
        onClick={() => onApply(timetable, preferences)}
        disabled={busy}
      >
        Apply variant {index + 1}
      </Button>
    </div>
  )
}
