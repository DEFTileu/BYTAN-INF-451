import { useId, useState, type FormEvent } from 'react'

import type { PlanOp, Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

type Kind = 'free_day' | 'earliest_start' | 'latest_end' | 'minimize_gaps'
const KINDS: Kind[] = ['free_day', 'earliest_start', 'latest_end', 'minimize_gaps']
const DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
// SDU students type "10", "10.30" or "9:30"; the server normalizes, this only rejects non-times.
const TIME = /^([01]?\d|2[0-3])([:.][0-5]\d)?$/

const FIELD =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-base text-fg outline-none focus:border-accent aria-[invalid=true]:border-danger max-sm:h-11'

/** A small editor for one preference. The chat is the main way to set them; this covers the simple cases. */
export function PreferenceForm() {
  const { t, view, actions } = usePlan()
  const ids = useId()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>('free_day')
  const [day, setDay] = useState<Weekday>('fri')
  const [time, setTime] = useState('')
  const [hard, setHard] = useState(true)
  const [touched, setTouched] = useState(false)

  const needsTime = kind === 'earliest_start' || kind === 'latest_end'
  const timeError = needsTime && touched && !TIME.test(time.trim())

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (needsTime && !TIME.test(time.trim())) return
    const prefs = view.preferences
    const op: PlanOp =
      kind === 'free_day'
        ? {
            op: 'set_preferences',
            free_days: [...prefs.free_days.filter((f) => f.day !== day), { day, hard }],
          }
        : kind === 'minimize_gaps'
          ? { op: 'set_preferences', minimize_gaps: true }
          : { op: 'set_preferences', [kind]: { time: time.trim(), hard } }
    actions.onOp(op)
    setOpen(false)
    setTime('')
    setTouched(false)
  }

  if (!open) {
    return (
      <Button size="sm" className={`self-start ${TOUCH}`} onClick={() => setOpen(true)}>
        <Icon name="tune" size={14} />
        {t.prefs.add}
      </Button>
    )
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={t.prefs.add}
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-3"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-kind`} className="text-[13px] font-medium">
          {t.prefs.kind}
        </label>
        <select
          id={`${ids}-kind`}
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
          className={FIELD}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t.prefs.kinds[k]}
            </option>
          ))}
        </select>
      </div>

      {kind === 'free_day' && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-day`} className="text-[13px] font-medium">
            {t.prefs.day}
          </label>
          <select
            id={`${ids}-day`}
            value={day}
            onChange={(e) => setDay(e.target.value as Weekday)}
            className={FIELD}
          >
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {t.days.long[d]}
              </option>
            ))}
          </select>
        </div>
      )}

      {needsTime && (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-time`} className="text-[13px] font-medium">
            {t.prefs.time}
          </label>
          <input
            id={`${ids}-time`}
            value={time}
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => setTime(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={timeError}
            aria-describedby={`${ids}-time-msg`}
            className={FIELD}
          />
          <p
            id={`${ids}-time-msg`}
            role={timeError ? 'alert' : undefined}
            className={
              timeError ? 'm-0 text-[13px] text-danger-ink' : 'm-0 text-[13px] text-fg-muted'
            }
          >
            {timeError ? t.prefs.timeInvalid : t.prefs.timeHint}
          </p>
        </div>
      )}

      {kind !== 'minimize_gaps' && (
        <label className="flex items-center gap-2 text-[13px] max-sm:min-h-11">
          <input
            type="checkbox"
            checked={hard}
            onChange={(e) => setHard(e.target.checked)}
            className="size-4 accent-accent"
          />
          {t.prefs.hardLabel}
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" size="sm" className={TOUCH}>
          {t.prefs.submit}
        </Button>
        <Button
          size="sm"
          className={TOUCH}
          onClick={() => {
            setOpen(false)
            setTouched(false)
          }}
        >
          {t.prefs.cancel}
        </Button>
      </div>
    </form>
  )
}
