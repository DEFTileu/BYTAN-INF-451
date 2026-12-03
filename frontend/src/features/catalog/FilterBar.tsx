import { useId, type RefObject } from 'react'

import type { CatalogFilters, Course, Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Select } from '@/components/ui/primitives'

import type { CatalogCopy } from './strings'
import { isFiltered, type CatalogQuery } from './useCatalog'

const LABEL = 'text-xs font-medium text-fg-muted'

function Choice({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string
  all: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-[1_1_9rem] flex-col gap-1.5 md:flex-[0_1_11rem]">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </div>
  )
}

/** Search and filters. The choices are the values the server says the offered courses have. */
export function FilterBar({
  query,
  options,
  onChange,
  onClear,
  searchRef,
  t,
}: {
  query: CatalogQuery
  options: CatalogFilters | undefined
  onChange: (patch: Partial<CatalogQuery>) => void
  onClear: () => void
  searchRef: RefObject<HTMLInputElement | null>
  t: CatalogCopy
}) {
  const searchId = useId()
  return (
    <form
      role="search"
      aria-label={t.filters}
      onSubmit={(e) => e.preventDefault()}
      className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1.5">
        <label htmlFor={searchId} className={LABEL}>
          {t.search}
        </label>
        <span className="flex h-10 items-center gap-2.5 rounded-[10px] border border-line-strong bg-surface px-3 text-fg-subtle focus-within:border-accent max-sm:h-11">
          <Icon name="search" size={16} />
          <input
            id={searchId}
            ref={searchRef}
            type="search"
            value={query.q}
            onChange={(e) => onChange({ q: e.target.value })}
            placeholder={t.searchPlaceholder}
            maxLength={100}
            className="h-full w-full min-w-0 bg-transparent text-base text-fg sm:text-[15px] outline-none placeholder:text-fg-subtle"
          />
        </span>
      </div>
      <Choice
        label={t.credits}
        all={t.all}
        value={query.credits === null ? '' : String(query.credits)}
        options={(options?.credits ?? []).map((n) => ({
          value: String(n),
          label: t.creditCount(n),
        }))}
        onChange={(v) => onChange({ credits: v ? Number(v) : null })}
      />
      <Choice
        label={t.weekday}
        all={t.all}
        value={query.weekday ?? ''}
        options={(options?.weekdays ?? []).map((d) => ({ value: d, label: t.days[d] }))}
        onChange={(v) => onChange({ weekday: (v || null) as Weekday | null })}
      />
      <Choice
        label={t.kind}
        all={t.all}
        value={query.kind ?? ''}
        options={(options?.kinds ?? []).map((k) => ({ value: k, label: t.kinds[k] }))}
        onChange={(v) => onChange({ kind: (v || null) as Course['kind'] | null })}
      />
      {/* SDU publishes no department, so for SDU accounts there is nothing to choose from. */}
      {!!options?.departments.length && (
        <Choice
          label={t.department}
          all={t.all}
          value={query.department ?? ''}
          options={options.departments.map((d) => ({ value: d, label: d }))}
          onChange={(v) => onChange({ department: v || null })}
        />
      )}
      {!!options?.elective_groups.length && (
        <Choice
          label={t.electiveGroup}
          all={t.all}
          value={query.electiveGroup ?? ''}
          options={options.elective_groups.map((g) => ({ value: g, label: g }))}
          onChange={(v) => onChange({ electiveGroup: v || null })}
        />
      )}
      {isFiltered(query) && (
        <Button variant="ghost" className="max-sm:h-11" onClick={onClear}>
          {t.clear}
        </Button>
      )}
    </form>
  )
}
