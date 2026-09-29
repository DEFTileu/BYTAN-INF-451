import { useQuery } from '@tanstack/react-query'

import { listCourses } from '@/api/generated'
import { unwrap } from '@/api/client'

export interface CourseFilters {
  search?: string
  department?: string
}

/**
 * The semester's course catalog. `staleTime` is per-query on purpose: the catalog is stable while
 * a student browses, the registration cart would not be.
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
