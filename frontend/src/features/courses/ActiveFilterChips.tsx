import { X } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/buttonVariants'
import type { CatalogFilterKey, FilterChip } from '@/features/courses/catalogFilters'

/**
 * What is currently filtering the catalog, and one control per filter to undo it.
 *
 * Renders nothing when no filter is on — an always-present row of disabled chips would be noise.
 * `Badge` is deliberately not reused: it is a `<span>`, and a dismissible chip has to be a button.
 */
export function ActiveFilterChips({
  chips,
  onRemove,
  onClearAll,
}: {
  chips: readonly FilterChip[]
  onRemove: (key: CatalogFilterKey) => void
  onClearAll: () => void
}) {
  if (chips.length === 0) return null

  return (
    <div role="group" aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={() => onRemove(chip.key)}
          className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        >
          {/* An sr-only prefix rather than aria-label, so the accessible name still contains the
              visible text (WCAG 2.5.3 Label in Name). */}
          <span className="sr-only">Remove filter: </span>
          {chip.label}, {chip.value}
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ))}
      <Button variant="ghost" size="sm" onClick={onClearAll}>
        Clear all filters
      </Button>
    </div>
  )
}
