import { FormField } from '@/components/ui/FormField'
import { Select } from '@/components/ui/Select'

export interface FilterOption {
  value: string
  label: string
}

/**
 * One catalog filter: a labelled native select whose first option turns the filter off.
 *
 * `hint` carries the reason a control is disabled, as visible text — a disabled control that only
 * looks grey explains nothing (docs/design-system.md, disabled state).
 */
export function CatalogFilterSelect({
  id,
  label,
  hint,
  value,
  offOption,
  options,
  disabled = false,
  onChange,
  className,
}: {
  id: string
  label: string
  hint?: string
  value: string
  offOption: string
  options: readonly FilterOption[]
  disabled?: boolean
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <div className={className}>
      <FormField id={id} label={label} hint={hint}>
        {(inputProps) => (
          <Select
            {...inputProps}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">{offOption}</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        )}
      </FormField>
    </div>
  )
}
