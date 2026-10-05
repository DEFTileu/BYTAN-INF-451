import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { ApiError, unwrap } from '@/api/client'
import {
  buildTimetable,
  checkEligibilityForSelection,
  getRegistrationContext,
  listCourses,
  type CourseListItemRead,
} from '@/api/generated'
import { endSessionIfRejected } from '@/features/auth/session'

const PAGE_SIZE = 20

export function useRegistrationPlanner(principal: string) {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<CourseListItemRead[]>([])
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const run = useRef(0)
  const [submission, setSubmission] = useState<{
    codes: string[]
    version: number
    run: number
  } | null>(null)
  const [variant, setVariant] = useState(0)
  const context = useQuery({
    queryKey: ['registration', principal, 'context'],
    queryFn: ({ signal }) => unwrap(getRegistrationContext({ signal })),
    retry: false,
    staleTime: Infinity,
  })
  const catalog = useQuery({
    queryKey: ['registration', principal, 'courses', search, offset],
    queryFn: ({ signal }) =>
      unwrap(
        listCourses({ query: { search: search || undefined, offset, limit: PAGE_SIZE }, signal }),
      ),
    enabled: Boolean(context.data) && !context.isError && !context.isFetching,
    retry: false,
    staleTime: 5 * 60 * 1000,
  })
  const currentSubmission = submission?.version === context.dataUpdatedAt ? submission : null
  const enabled = Boolean(currentSubmission) && !context.isFetching && !context.isError
  const eligibility = useQuery({
    queryKey: ['registration', principal, 'eligibility', currentSubmission],
    queryFn: ({ signal }) =>
      unwrap(
        checkEligibilityForSelection({
          body: { course_codes: currentSubmission?.codes ?? [] },
          signal,
        }),
      ),
    enabled,
    retry: false,
    staleTime: Infinity,
  })
  const timetable = useQuery({
    queryKey: ['registration', principal, 'timetable', currentSubmission],
    queryFn: ({ signal }) =>
      unwrap(
        buildTimetable({
          body: { course_codes: currentSubmission?.codes ?? [], limit: 5 },
          signal,
        }),
      ),
    enabled,
    retry: false,
    staleTime: Infinity,
  })

  const failure = [context.error, catalog.error, eligibility.error, timetable.error].find(
    (error) => error instanceof ApiError && error.code === 'not_authenticated',
  )
  useEffect(() => {
    if (!(failure instanceof ApiError)) return
    endSessionIfRejected(queryClient, failure)
  }, [failure, queryClient])

  function discardResults() {
    void queryClient.cancelQueries({ queryKey: ['registration', principal, 'eligibility'] })
    void queryClient.cancelQueries({ queryKey: ['registration', principal, 'timetable'] })
    setSubmission(null)
    setVariant(0)
  }

  function toggleCourse(course: CourseListItemRead) {
    discardResults()
    setSelected((current) =>
      current.some((item) => item.code === course.code)
        ? current.filter((item) => item.code !== course.code)
        : [...current, course],
    )
  }

  function reset() {
    discardResults()
    setSelected([])
  }

  function submit() {
    if (!selected.length || !context.data || context.isFetching || catalog.isFetching) return
    setVariant(0)
    setSubmission({
      codes: selected.map((course) => course.code),
      version: context.dataUpdatedAt,
      run: ++run.current,
    })
  }

  function refreshContext() {
    discardResults()
    void queryClient.invalidateQueries({ queryKey: ['registration', principal, 'courses'] })
    void context.refetch()
  }

  return {
    context,
    catalog,
    selected,
    search,
    offset,
    variant,
    setVariant,
    submitted: enabled,
    eligibility,
    timetable,
    busy: enabled && (eligibility.isFetching || timetable.isFetching),
    toggleCourse,
    reset,
    submit,
    refreshContext,
    setSearch: (value: string) => {
      setSearch(value)
      setOffset(0)
    },
    previousPage: () => setOffset((current) => Math.max(0, current - PAGE_SIZE)),
    nextPage: () => setOffset((current) => current + PAGE_SIZE),
  }
}

export type RegistrationPlanner = ReturnType<typeof useRegistrationPlanner>
