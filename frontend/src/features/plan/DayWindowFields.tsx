import { useId } from 'react'

import type { Weekday } from '@/api/types'
import { Select } from '@/components/ui/primitives'

import type { WindowDraft, WindowError } from './dayWindows'
import { usePlan } from './PlanContext'

const DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const BIASES = ['none', 'early', 'late'] as const

const FIELD =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-base text-fg outline-none focus:border-accent aria-[invalid=true]:border-danger max-sm:h-11'

/** The day, its two time bounds and the early/late lean of one window; the form owns the draft and its validation. */
export function DayWindowFields({
  draft,
  error,
  onChange,
  onBlur,
}: {
  draft: WindowDraft
  error: WindowError | null
  onChange: (patch: Partial<WindowDraft>) => void
  onBlur: () => void
}) {
  const { t } = usePlan()
  const ids = useId()
  const message = error
    ? { empty: t.prefs.windowEmpty, time: t.prefs.timeInvalid, order: t.prefs.windowOrder }[error]
    : null
  const timeField = (key: 'from' | 'to', label: string) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={`${ids}-${key}`} className="text-[13px] font-medium">
        {label}
      </label>
      <input
        id={`${ids}-${key}`}
        value={draft[key]}
        inputMode="numeric"
        autoComplete="off"
        placeholder="10:00"
        onChange={(e) => onChange({ [key]: e.target.value })}
        onBlur={onBlur}
        aria-invalid={!!error && error !== 'empty'}
        aria-describedby={`${ids}-msg`}
        className={FIELD}
      />
    </div>
  )
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-day`} className="text-[13px] font-medium">
          {t.prefs.day}
        </label>
        <Select
          id={`${ids}-day`}
          value={draft.day}
          onChange={(e) => onChange({ day: e.target.value as Weekday })}
        >
          {DAYS.map((d) => (
            <option key={d} value={d}>
              {t.days.long[d]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex gap-2">
        {timeField('from', t.prefs.from)}
        {timeField('to', t.prefs.to)}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-bias`} className="text-[13px] font-medium">
          {t.prefs.bias}
        </label>
        <Select
          id={`${ids}-bias`}
          value={draft.bias}
          onChange={(e) => onChange({ bias: e.target.value as WindowDraft['bias'] })}
        >
          {BIASES.map((b) => (
            <option key={b} value={b}>
              {t.prefs.biasOptions[b]}
            </option>
          ))}
        </Select>
      </div>
      <p
        id={`${ids}-msg`}
        role={message ? 'alert' : undefined}
        className={message ? 'm-0 text-[13px] text-danger-ink' : 'm-0 text-[13px] text-fg-muted'}
      >
        {message ?? t.prefs.timeHint}
      </p>
    </>
  )
}
