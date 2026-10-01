import { SlidersHorizontal } from 'lucide-react'
import { useId, useState, type Ref } from 'react'

import { Button } from '@/components/ui/Button'
import {
  countActiveFilters,
  WEEKDAYS,
  type CatalogFilterKey,
  type CatalogFilterValues,
} from '@/features/courses/catalogFilters'
import { CatalogFilterSelect, type FilterOption } from '@/features/courses/CatalogFilterSelect'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { formatWeekdayLong } from '@/lib/time'

/**
 * Keeps the value that is actually applied selectable even before the option list has loaded —
 * otherwise a native `<select>` whose value is missing from its options silently displays the "off"
 * option while the filter is still on.
 */
function withSelected(options: readonly FilterOption[], selected: string): FilterOption[] {
  if (!selected || options.some((option) => option.value === selected)) return [...options]
  return [...options, { value: selected, label: selected }]
}

/**
 * The three catalog filters. They combine — the server returns the intersection — and none of them
 * replaces another.
 *
 * Below 768px the controls collapse behind a disclosure so the catalog itself stays on screen. It
 * is a disclosure, not a modal: no overlay, no focus trap, and the active-filter chips stay outside
 * it so a collapsed bar never hides what is applied.
 */
export function CourseFilterBar({
  containerRef,
  filters,
  departments,
  creditValues,
  onFilterChange,
  disabledReason,
  optionsDisabledReason,
  defaultExpanded = false,
}: {
  /** The screen uses this to put focus back into the bar when a chip removes itself. */
  containerRef?: Ref<HTMLDivElement>
  filters: CatalogFilterValues
  departments: readonly string[]
  creditValues: readonly number[]
  onFilterChange: (key: CatalogFilterKey, value: string | undefined) => void
  /** Set while no filter can be used at all — shown as visible text beside the bar. */
  disabledReason?: string
  /** Set when the Program and Credits option lists are unavailable. Weekday keeps working. */
  optionsDisabledReason?: string
  defaultExpanded?: boolean
}) {
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [expanded, setExpanded] = useState(defaultExpanded)
  const panelId = useId()

  const activeCount = countActiveFilters(filters)
  const allDisabled = Boolean(disabledReason)
  const optionsDisabled = allDisabled || Boolean(optionsDisabledReason)
  // When the whole bar is off, the reason is stated once below it rather than repeated under each
  // of the three controls.
  const optionsHint = disabledReason ? undefined : optionsDisabledReason

  const department = filters.department ?? ''
  const credits = filters.credits == null ? '' : String(filters.credits)

  const panel = (
    <div id={panelId} className="flex flex-col gap-3 md:flex-row md:items-start">
      <CatalogFilterSelect
        id="filter-department"
        label="Program"
        hint={optionsHint}
        className="md:w-48"
        value={department}
        offOption="All programs"
        disabled={optionsDisabled}
        options={withSelected(
          departments.map((name) => ({ value: name, label: name })),
          department,
        )}
        onChange={(value) => onFilterChange('department', value || undefined)}
      />

      <CatalogFilterSelect
        id="filter-credits"
        label="Credits"
        hint={optionsHint}
        className="md:w-48"
        value={credits}
        offOption="Any credits"
        disabled={optionsDisabled}
        options={withSelected(
          creditValues.map((value) => ({ value: String(value), label: String(value) })),
          credits,
        )}
        onChange={(value) => onFilterChange('credits', value || undefined)}
      />

      <CatalogFilterSelect
        id="filter-weekday"
        label="Weekday"
        // The endpoint matches courses that have a session that day; it does not exclude the rest
        // of their timetable.
        hint={disabledReason ? undefined : 'Courses with a session that day.'}
        className="md:w-48"
        value={filters.weekday ?? ''}
        offOption="Any day"
        disabled={allDisabled}
        options={WEEKDAYS.map((day) => ({ value: day, label: formatWeekdayLong(day) }))}
        onChange={(value) => onFilterChange('weekday', value || undefined)}
      />
    </div>
  )

  if (isDesktop) {
    return (
      <div
        ref={containerRef}
        role="group"
        aria-label="Catalog filters"
        // Not tab-reachable; the last-resort focus target when every control inside is disabled,
        // so the reason text next to it is what a screen reader lands on.
        tabIndex={-1}
        className="space-y-2"
      >
        {panel}
        {disabledReason ? (
          <p className="text-sm text-[var(--color-fg-muted)]">{disabledReason}</p>
        ) : null}
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label="Catalog filters"
      tabIndex={-1}
      className="space-y-3"
    >
      <Button
        variant="secondary"
        className="w-full justify-between"
        aria-expanded={expanded}
        // Only while the panel is in the document: `aria-controls` pointing at a missing id is
        // worse than none, and `aria-expanded` alone is valid.
        aria-controls={expanded ? panelId : undefined}
        onClick={() => setExpanded((open) => !open)}
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
          {activeCount > 0 ? `Filters (${activeCount})` : 'Filters'}
        </span>
      </Button>
      {expanded ? panel : null}
      {disabledReason ? (
        <p className="text-sm text-[var(--color-fg-muted)]">{disabledReason}</p>
      ) : null}
    </div>
  )
}
