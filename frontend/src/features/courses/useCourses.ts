import { useInfiniteQuery, useQuery } from '@tanstack/react-query'

import { listCourses, type Weekday } from '@/api/generated'
import { unwrap } from '@/api/client'

export interface CourseFilters {
  search?: string
  department?: string
  credits?: number
  /** The course has a session that day — that is what the endpoint matches, not "only that day". */
  weekday?: Weekday
}

/**
 * Only the filters that are actually on. Used for both the request and the query key, so the
 * unfiltered catalog is one cache entry however the caller spelled "no filters".
 *
 * `credits` is compared with `!= null` rather than truthiness: a future 0-credit course must not
 * be silently unfilterable.
 */
function activeFilters(filters: CourseFilters) {
  return {
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.department ? { department: filters.department } : {}),
    ...(filters.credits != null ? { credits: filters.credits } : {}),
    ...(filters.weekday ? { weekday: filters.weekday } : {}),
  }
}

/**
 * The semester's course catalog. `staleTime` is per-query on purpose: the catalog is stable while
 * a student browses, the registration cart would not be.
 *
 * The server intersects the filters it is given; the frontend never narrows the list itself.
 */
export function useCourses(filters: CourseFilters = {}) {
  const query = activeFilters(filters)

  return useQuery({
    queryKey: ['courses', query],
    queryFn: () => unwrap(listCourses({ query: { ...query, limit: 100 } })),
    staleTime: 5 * 60 * 1000,
  })
}

const PAGE_SIZE = 100

/**
 * The same catalog, paged by the offset the server echoes back. The next page starts after the
 * items actually received, so a short page can never skip or repeat a course. A new filter set is
 * a new query key and starts again from the first page.
 */
export function useCourseCatalog(filters: CourseFilters = {}) {
  const query = activeFilters(filters)

  return useInfiniteQuery({
    queryKey: ['courses', 'catalog', query],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      unwrap(listCourses({ query: { ...query, limit: PAGE_SIZE, offset: pageParam } })),
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length
      return last.items.length > 0 && next < last.total ? next : undefined
    },
    staleTime: 5 * 60 * 1000,
  })
}
