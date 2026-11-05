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
  sunday: 'Sun',
}

const WEEKDAY_LONG_LABELS: Record<string, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
}

const LOCAL_WEEKDAYS: Record<string, Record<string, string>> = {
  ru: {
    monday: 'Понедельник',
    tuesday: 'Вторник',
    wednesday: 'Среда',
    thursday: 'Четверг',
    friday: 'Пятница',
    saturday: 'Суббота',
    sunday: 'Воскресенье',
  },
  kk: {
    monday: 'Дүйсенбі',
    tuesday: 'Сейсенбі',
    wednesday: 'Сәрсенбі',
    thursday: 'Бейсенбі',
    friday: 'Жұма',
    saturday: 'Сенбі',
    sunday: 'Жексенбі',
  },
}

const LOCAL_SHORT_WEEKDAYS: Record<string, Record<string, string>> = {
  ru: {
    monday: 'Пн',
    tuesday: 'Вт',
    wednesday: 'Ср',
    thursday: 'Чт',
    friday: 'Пт',
    saturday: 'Сб',
    sunday: 'Вс',
  },
  kk: {
    monday: 'Дс',
    tuesday: 'Сс',
    wednesday: 'Ср',
    thursday: 'Бс',
    friday: 'Жм',
    saturday: 'Сн',
    sunday: 'Жс',
  },
}

/** `"09:00:00"` → `"09:00"`. */
export function formatTime(value: string): string {
  return value.slice(0, 5)
}

export function formatWeekday(value: string, language = 'en'): string {
  return LOCAL_SHORT_WEEKDAYS[language]?.[value] ?? WEEKDAY_LABELS[value] ?? value
}

/** `"monday"` → `"Monday"`, for screen-reader text where `Mon` would be read letter by letter. */
export function formatWeekdayLong(value: string, language = 'en'): string {
  return LOCAL_WEEKDAYS[language]?.[value] ?? WEEKDAY_LONG_LABELS[value] ?? value
}

export function formatSlot(
  slot: { weekday: string; start: string; end: string },
  language = 'en',
): string {
  return `${formatWeekday(slot.weekday, language)} ${formatTime(slot.start)}–${formatTime(slot.end)}`
}
