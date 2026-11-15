import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { ApiError, api } from '@/api/http'
import type {
  ElectiveOptionsView,
  FinalizeResponse,
  OpResult,
  PlanConflict,
  PlanOp,
  PlanOpsResult,
  PlanView,
  TermList,
} from '@/api/types'

/** Everything about a plan hangs off its term, so switching terms never mixes two plans. */
export const planKeys = {
  terms: ['plan-terms'] as const,
  view: (term: string) => ['plan', term] as const,
  electivesOf: (term: string) => ['plan-electives', term] as const,
  electives: (term: string, slot: string) => ['plan-electives', term, slot] as const,
  checklist: ['plan-checklist'] as const,
}

const at = (path: string, term: string) => `${path}?term=${encodeURIComponent(term)}`

export const useTerms = () =>
  useQuery({ queryKey: planKeys.terms, queryFn: () => api<TermList>('/api/terms') })

export const usePlanView = (term: string | undefined) =>
  useQuery({
    queryKey: planKeys.view(term ?? ''),
    queryFn: () => api<PlanView>(at('/api/plan', term ?? '')),
    enabled: !!term,
  })

export const electiveOptionsQuery = (term: string, slot: string) => ({
  queryKey: planKeys.electives(term, slot),
  queryFn: () =>
    api<ElectiveOptionsView>(at(`/api/plan/electives/${encodeURIComponent(slot)}`, term)),
})

export interface PlanCall {
  route: 'ops' | 'alternatives' | 'select' | 'refresh' | 'repair' | 'finalize' | 'undo'
  body?: Record<string, unknown>
  /** Sends the cached view's version as expected_version. */
  versioned?: boolean
}

export const planCall = {
  ops: (ops: PlanOp[]): PlanCall => ({ route: 'ops', body: { ops }, versioned: true }),
  alternatives: (): PlanCall => ({ route: 'alternatives' }),
  select: (alternative_id: string): PlanCall => ({
    route: 'select',
    body: { alternative_id },
    versioned: true,
  }),
  refresh: (): PlanCall => ({ route: 'refresh' }),
  repair: (proposal_id: string): PlanCall => ({
    route: 'repair',
    body: { proposal_id },
    versioned: true,
  }),
  finalize: (confirmed: boolean): PlanCall => ({
    route: 'finalize',
    body: { confirmed },
    versioned: true,
  }),
  undo: (): PlanCall => ({ route: 'undo' }),
}

export interface PlanOutcome {
  view: PlanView
  /** What the operations answered; empty for the routes that answer a bare view. */
  results: OpResult[]
  /** The plan had moved on: `view` is the server's current one, not the result of the call. */
  stale: boolean
}

type PlanReply = PlanView | PlanOpsResult | FinalizeResponse

/**
 * One plan operation at a time. Its result goes into the cache, so the pane always shows what the
 * server holds; on a 409 the fresh view the server sent along replaces the cached one.
 */
export function usePlanCall(term: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (call: PlanCall): Promise<PlanOutcome> => {
      const path = at(`/api/plan/${call.route}`, term ?? '')
      const version = qc.getQueryData<PlanView>(planKeys.view(term ?? ''))?.version
      const body = call.versioned ? { ...call.body, expected_version: version } : call.body
      try {
        const reply = await api<PlanReply>(path, { method: 'POST', body })
        return {
          view: 'view' in reply ? reply.view : reply,
          results: 'results' in reply ? reply.results : [],
          stale: false,
        }
      } catch (error) {
        const conflict = error instanceof ApiError && error.status === 409
        const view = conflict ? (error.body as Partial<PlanConflict> | undefined)?.view : undefined
        if (view) return { view, results: [], stale: true }
        throw error
      }
    },
    onSuccess: ({ view }) => {
      qc.setQueryData(planKeys.view(view.term.term_id), view)
      // The options' "fits" facts depend on the plan.
      void qc.invalidateQueries({ queryKey: planKeys.electivesOf(view.term.term_id) })
    },
  })
}

/**
 * Ticking a row shows at once and is sent as the whole set. It is not part of `usePlanCall`: the
 * pane disables itself while that runs, which would drop the focus from the box just ticked.
 */
export function usePlanChecklist(term: string | undefined) {
  const qc = useQueryClient()
  const key = planKeys.view(term ?? '')
  const mutation = useMutation({
    mutationKey: planKeys.checklist,
    mutationFn: (done: string[]) =>
      api<PlanView>(at('/api/plan/checklist', term ?? ''), { method: 'PUT', body: { done } }),
    onSettled: (view) => {
      // A later tick is still on its way: its answer is the one that counts.
      if (qc.isMutating({ mutationKey: planKeys.checklist }) > 1) return
      if (view) qc.setQueryData(key, view)
      else void qc.invalidateQueries({ queryKey: key })
    },
  })
  const toggle = (section: string, done: boolean) => {
    const current = qc.getQueryData<PlanView>(key)
    if (!current?.final) return
    const rest = current.final.done.filter((id) => id !== section)
    const next = done ? [...rest, section] : rest
    qc.setQueryData<PlanView>(key, { ...current, final: { ...current.final, done: next } })
    mutation.mutate(next)
  }
  return { toggle, isError: mutation.isError, reset: mutation.reset }
}
