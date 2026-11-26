import { useCallback, useState } from 'react'
import { useQueries, useQueryClient } from '@tanstack/react-query'

import { courseFactsQuery, courseSectionsQuery } from '@/api/plan'

import type { Lookup } from './types'

type QueryOf<T> = (
  term: string,
  code: string,
  chatId?: string,
) => { queryKey: readonly unknown[]; queryFn: () => Promise<T> }

/** Lookups by course code are asked for when the student opens something, and kept per term. */
function useLookups<T>(term: string | undefined, chatId: string | undefined, queryOf: QueryOf<T>) {
  const qc = useQueryClient()
  const [asked, setAsked] = useState<{ term: string | undefined; codes: string[] }>({
    term,
    codes: [],
  })
  const codes = asked.term === term ? asked.codes : []
  const queries = useQueries({ queries: codes.map((code) => queryOf(term ?? '', code, chatId)) })

  const lookups: Record<string, Lookup<T>> = {}
  codes.forEach((code, i) => {
    const q = queries[i]
    lookups[code] = q?.data
      ? { status: 'ready', data: q.data }
      : q?.isError && !q.isFetching
        ? { status: 'error' }
        : { status: 'loading' }
  })

  // Stable, so a pane can ask from an effect without asking again on every render.
  const request = useCallback(
    (code: string) => {
      setAsked((prev) => {
        const known = prev.term === term ? prev.codes : []
        return known.includes(code) ? prev : { term, codes: [...known, code] }
      })
      // Asking again for a code already held is a retry.
      void qc.refetchQueries({ queryKey: queryOf(term ?? '', code, chatId).queryKey, exact: true })
    },
    [qc, term, chatId, queryOf],
  )
  return { lookups, request }
}

export function useCourseLookups(term: string | undefined, chatId?: string) {
  const sections = useLookups(term, chatId, courseSectionsQuery)
  const facts = useLookups(term, chatId, courseFactsQuery)
  return {
    sections: sections.lookups,
    facts: facts.lookups,
    requestSections: sections.request,
    requestFacts: facts.request,
  }
}
