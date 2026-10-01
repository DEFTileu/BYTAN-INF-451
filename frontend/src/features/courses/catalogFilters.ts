import type { Weekday } from '@/api/generated'
import { formatWeekdayLong } from '@/lib/time'

/**
 * Declared as a `Record<Weekday, …>` on purpose: if the generated `Weekday` union ever gains a
 * member, this object stops typechecking instead of silently dropping a day from the filter.
 * The numbers are the catalog's own Monday-to-Saturday order.
 */
const WEEKDAY_ORDER: Record<Weekday, number> = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
}

/** Every weekday the API accepts, in week order. API values stay lowercase; only labels are cased. */
export const WEEKDAYS: readonly Weekday[] = (Object.keys(WEEKDAY_ORDER) as Weekday[]).sort(
  (a, b) => WEEKDAY_ORDER[a] - WEEKDAY_ORDER[b],
)

export function isWeekday(value: string): value is Weekday {
  return Object.prototype.hasOwnProperty.call(WEEKDAY_ORDER, value)
}

/** The three catalog filters, already validated. `search` is tracked separately — it is not one of them. */
export interface CatalogFilterValues {
  department?: string
  credits?: number
  weekday?: Weekday
}

export type CatalogFilterKey = keyof CatalogFilterValues

/**
 * Student-facing names. `department` is labelled "Program" because that is the word the story uses;
 * the API field keeps its own name.
 */
export const FILTER_LABELS: Record<CatalogFilterKey, string> = {
  department: 'Program',
  credits: 'Credits',
  weekday: 'Weekday',
}

export const FILTER_KEYS: readonly CatalogFilterKey[] = ['department', 'credits', 'weekday']

export interface FilterChip {
  key: CatalogFilterKey
  label: string
  value: string
}

/** One chip per filter that is on, in control order. Empty when nothing is filtered. */
export function activeFilterChips(filters: CatalogFilterValues): FilterChip[] {
  const chips: FilterChip[] = []
  if (filters.department) {
    chips.push({ key: 'department', label: FILTER_LABELS.department, value: filters.department })
  }
  if (filters.credits != null) {
    chips.push({ key: 'credits', label: FILTER_LABELS.credits, value: String(filters.credits) })
  }
  if (filters.weekday) {
    chips.push({
      key: 'weekday',
      label: FILTER_LABELS.weekday,
      value: formatWeekdayLong(filters.weekday),
    })
  }
  return chips
}

export function countActiveFilters(filters: CatalogFilterValues): number {
  return activeFilterChips(filters).length
}

export function joinPhrases(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/**
 * The active filters as one sentence fragment, for the empty state — "program Computer Science,
 * 6 credits and a session on Monday". Generated from state so it can never drift from what is
 * actually applied.
 */
export function describeFilters(filters: CatalogFilterValues, search?: string): string {
  const parts: string[] = []
  if (filters.department) parts.push(`program ${filters.department}`)
  if (filters.credits != null) {
    parts.push(`${filters.credits} ${filters.credits === 1 ? 'credit' : 'credits'}`)
  }
  // The backend reads this as "the course has a session that day", not "only that day".
  if (filters.weekday) parts.push(`a session on ${formatWeekdayLong(filters.weekday)}`)
  if (search) parts.push(`the search term “${search}”`)
  return joinPhrases(parts)
}

export interface ParsedFilterParams {
  values: CatalogFilterValues
  /** Labels of params that were present but unusable, so the UI can say which it ignored. */
  ignored: string[]
}

/**
 * Reads the three filters out of the URL. A value the API would reject is dropped rather than sent:
 * a shared link with `?weekday=funday` must still open the catalog.
 */
export function parseFilterParams(params: URLSearchParams): ParsedFilterParams {
  const values: CatalogFilterValues = {}
  const ignored: string[] = []

  const department = params.get('department')?.trim()
  if (department) values.department = department

  const credits = params.get('credits')?.trim()
  if (credits) {
    const parsed = Number(credits)
    if (Number.isInteger(parsed) && parsed >= 0) values.credits = parsed
    else ignored.push(FILTER_LABELS.credits)
  }

  const weekday = params.get('weekday')?.trim()
  if (weekday) {
    if (isWeekday(weekday)) values.weekday = weekday
    else ignored.push(FILTER_LABELS.weekday)
  }

  return { values, ignored }
}
