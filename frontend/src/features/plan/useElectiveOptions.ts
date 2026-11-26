import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'

import { electiveOptionsQuery } from '@/api/plan'

import type { ElectiveOptionsState } from './types'

/** Slot options are loaded when the student opens a slot, not with the plan; they are kept per term. */
export function useElectiveOptions(term: string | undefined, chatId?: string) {
  const [asked, setAsked] = useState<{ term: string | undefined; slots: string[] }>({
    term,
    slots: [],
  })
  const slots = asked.term === term ? asked.slots : []
  const queries = useQueries({
    queries: slots.map((slot) => electiveOptionsQuery(term ?? '', slot, chatId)),
  })

  const options: Record<string, ElectiveOptionsState> = {}
  slots.forEach((slot, i) => {
    const q = queries[i]
    options[slot] = q?.data
      ? { status: 'ready', view: q.data }
      : q?.isError && !q.isFetching
        ? { status: 'error' }
        : { status: 'loading' }
  })

  const request = (slot: string) => {
    const i = slots.indexOf(slot)
    if (i >= 0) void queries[i]?.refetch()
    else setAsked({ term, slots: [...slots, slot] })
  }
  return { options, request }
}
