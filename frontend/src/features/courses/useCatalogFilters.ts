import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

import {
  FILTER_KEYS,
  parseFilterParams,
  type CatalogFilterKey,
  type CatalogFilterValues,
} from '@/features/courses/catalogFilters'

export interface CatalogFiltersState {
  search: string
  setSearch: (value: string) => void
  filters: CatalogFilterValues
  /** Labels of URL params that were present but unusable. */
  ignoredParams: string[]
  setFilter: (key: CatalogFilterKey, value: string | undefined) => void
  clearFilters: () => void
}

/**
 * The catalog's search term and its three filters, held in the URL so a reload or a shared link
 * restores the whole combination. Every write is `replace` — filtering is not navigation, and each
 * keystroke or select change must not become a back-button step.
 */
export function useCatalogFilters(): CatalogFiltersState {
  const [params, setParams] = useSearchParams()
  const search = params.get('search') ?? ''
  const { values, ignored } = useMemo(() => parseFilterParams(params), [params])

  const setSearch = useCallback(
    (value: string) => {
      const next = new URLSearchParams(params)
      if (value) next.set('search', value)
      else next.delete('search')
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  const setFilter = useCallback(
    (key: CatalogFilterKey, value: string | undefined) => {
      const next = new URLSearchParams(params)
      // A filter that is off is absent from the URL, never present as an empty value.
      if (value) next.set(key, value)
      else next.delete(key)
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  /** Resets the three filters. The search term is a separate control and survives. */
  const clearFilters = useCallback(() => {
    const next = new URLSearchParams(params)
    for (const key of FILTER_KEYS) next.delete(key)
    setParams(next, { replace: true })
  }, [params, setParams])

  return { search, setSearch, filters: values, ignoredParams: ignored, setFilter, clearFilters }
}
