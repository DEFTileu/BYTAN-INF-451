import { useQuery } from '@tanstack/react-query'

import { listCourses } from '@/api/generated'
import { unwrap } from '@/api/client'

export interface CourseFilters {
  search?: string
  department?: string
}

/**
 * The semester's course catalog.
 *
 * `staleTime` is a deliberate choice per query: the catalog does not change while a student is
 * browsing, so re-fetching it on every focus change would be noise. The registration cart, by
 * contrast, would use a much shorter one.
 */
export function useCourses(filters: CourseFilters = {}) {
  return useQuery({
    queryKey: ['courses', filters],
    queryFn: () =>
      unwrap(
        listCourses({
          query: {
            search: filters.search || undefined,
            department: filters.department || undefined,
            limit: 100,
          },
        }),
      ),
    staleTime: 5 * 60 * 1000,
  })
}
