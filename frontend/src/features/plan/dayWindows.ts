import type { DayWindowInput, DayWindowPref, Weekday } from '@/api/types'

// SDU students type "10", "10.30" or "9:30"; the server normalizes, this only rejects non-times.
export const TIME = /^([01]?\d|2[0-3])(?:[:.]([0-5]\d))?$/

export interface WindowDraft {
  day: Weekday
  from: string
  to: string
  bias: 'none' | 'early' | 'late'
  hard: boolean
}

export const EMPTY_WINDOW: WindowDraft = { day: 'mon', from: '', to: '', bias: 'none', hard: true }

export function draftForDay(stored: DayWindowPref[], day: Weekday): WindowDraft {
  const saved = stored.find((w) => w.day === day)
  return saved
    ? {
        day,
        from: saved.earliest_start ?? '',
        to: saved.latest_end ?? '',
        bias: saved.bias ?? 'none',
        hard: saved.hard,
      }
    : { ...EMPTY_WINDOW, day }
}

export type WindowError = 'empty' | 'time' | 'order'

function minutes(time: string): number | null {
  const m = TIME.exec(time)
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null
}

/** What is wrong with the form's window, if anything: a bound that is no time, a start after the end, or nothing set. */
export function windowError(draft: WindowDraft): WindowError | null {
  const from = draft.from.trim()
  const to = draft.to.trim()
  if (!from && !to && draft.bias === 'none') return 'empty'
  const start = from ? minutes(from) : null
  const end = to ? minutes(to) : null
  if ((from && start === null) || (to && end === null)) return 'time'
  return start !== null && end !== null && start > end ? 'order' : null
}

/** A stored window as the input the server takes back. */
export const windowInput = (w: DayWindowPref): DayWindowInput => ({
  day: w.day,
  earliest_start: w.earliest_start,
  latest_end: w.latest_end,
  hard: w.hard,
  bias: w.bias,
})

/** The whole list with the draft in it: a day appears once, so the draft replaces that day's window. */
export function windowsWith(stored: DayWindowPref[], draft: WindowDraft): DayWindowInput[] {
  const timed = !!(draft.from.trim() || draft.to.trim())
  return [
    ...stored.filter((w) => w.day !== draft.day).map(windowInput),
    {
      day: draft.day,
      earliest_start: draft.from.trim() || null,
      latest_end: draft.to.trim() || null,
      // A window that only leans early or late has no time to be strict about.
      hard: timed && draft.hard,
      bias: draft.bias === 'none' ? null : draft.bias,
    },
  ]
}
