/**
 * Presentation helpers for times and weekdays.
 *
 * Formatting a time for display is presentation. Deciding whether two times overlap is a domain
 * decision and lives in `backend/app/domain/timetable/` — two implementations of that rule would
 * eventually disagree, and the wrong one would be the one on screen.
 */

const WEEKDAY_LABELS: Record<string, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
}

/** `"09:00:00"` → `"09:00"`. The API sends ISO times; only hours and minutes matter to a student. */
export function formatTime(value: string): string {
  return value.slice(0, 5)
}

export function formatWeekday(value: string): string {
  return WEEKDAY_LABELS[value] ?? value
}

export function formatSlot(slot: { weekday: string; start: string; end: string }): string {
  return `${formatWeekday(slot.weekday)} ${formatTime(slot.start)}–${formatTime(slot.end)}`
}
