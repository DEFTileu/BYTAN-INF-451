import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from '@/api/http'
import type { CatalogView, Course, Weekday } from '@/api/types'

/** What the student has typed and picked. `null` means the filter is off. */
export interface CatalogQuery {
  q: string
  credits: number | null
  weekday: Weekday | null
  kind: Course['kind'] | null
  department: string | null
  electiveGroup: string | null
}

export const NO_FILTERS: CatalogQuery = {
  q: '',
  credits: null,
  weekday: null,
  kind: null,
  department: null,
  electiveGroup: null,
}

export const isFiltered = (query: CatalogQuery) =>
  query.q.trim() !== '' ||
  query.credits !== null ||
  query.weekday !== null ||
  query.kind !== null ||
  query.department !== null ||
  query.electiveGroup !== null

/** The server filters: the page sends what was picked and shows what comes back. */
export function useCatalog(query: CatalogQuery) {
  const sent = { ...query, q: query.q.trim() }
  return useQuery({
    queryKey: ['catalog', sent],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams()
      if (sent.q) params.set('q', sent.q)
      if (sent.credits !== null) params.set('credits', String(sent.credits))
      if (sent.weekday) params.set('weekday', sent.weekday)
      if (sent.kind) params.set('kind', sent.kind)
      if (sent.department) params.set('department', sent.department)
      if (sent.electiveGroup) params.set('elective_group', sent.electiveGroup)
      const search = params.toString()
      return api<CatalogView>(search ? `/api/catalog?${search}` : '/api/catalog', { signal })
    },
    // The list stays on screen while the next filter loads, instead of flashing a skeleton.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  })
}
