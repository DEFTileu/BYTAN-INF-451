// SDU's day: period n (1-based) starts at 08:30 + (n-1) hours and lasts 50 minutes, then a
// 10-minute break. P1 08:30–09:20 … P13 20:30–21:20.
export const FIRST_START = 8 * 60 + 30
export const PERIOD_COUNT = 13

export const PERIODS = Array.from({ length: PERIOD_COUNT }, (_, i) => {
  const start = FIRST_START + i * 60
  return { n: i + 1, start: fmt(start), end: fmt(start + 50) }
})

export function toMinutes(hhmm: string): number {
  const [h = 0, m = 0] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function fmt(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** 0-based index of the first period and how many periods a meeting covers. */
export function periodSpan(start: string, end: string): { first: number; count: number } {
  const s = toMinutes(start)
  const first = Math.max(0, Math.round((s - FIRST_START) / 60))
  const count = Math.max(1, Math.round((toMinutes(end) - s + 10) / 60))
  return { first, count }
}

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const
export const WEEKDAY_LABEL: Record<string, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
}
