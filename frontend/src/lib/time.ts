/**
 * Presentation helpers for times and weekdays.
 *
 * Formatting is presentation; deciding whether two times overlap is a domain rule and lives in
 * `backend/app/domain/timetable/`.
 */

const WEEKDAY_LABELS: Record<string, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
}

/** `"09:00:00"` → `"09:00"`. */
export function formatTime(value: string): string {
  return value.slice(0, 5)
}

export function formatWeekday(value: string): string {
  return WEEKDAY_LABELS[value] ?? value
}

export function formatSlot(slot: { weekday: string; start: string; end: string }): string {
  return `${formatWeekday(slot.weekday)} ${formatTime(slot.start)}–${formatTime(slot.end)}`
}
