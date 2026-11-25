import { useState } from 'react'
import {
  replaceEqualDeep,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'

import { ApiError, api } from '@/api/http'
import type {
  CourseFacts,
  CourseSections,
  ElectiveOptionsView,
  FinalizeResponse,
  OpResult,
  PlanConflict,
  PlanOp,
  PlanOpsResult,
  PlanView,
  SeatChange,
  SeatRefresh,
  TermList,
} from '@/api/types'

/** Everything about a plan hangs off its term, so switching terms never mixes two plans. */
export const planKeys = {
  terms: ['plan-terms'] as const,
  view: (term: string) => ['plan', term] as const,
  electivesOf: (term: string) => ['plan-electives', term] as const,
  electives: (term: string, slot: string) => ['plan-electives', term, slot] as const,
  sectionsOf: (term: string) => ['plan-sections', term] as const,
  sections: (term: string, code: string) => ['plan-sections', term, code] as const,
  factsOf: (term: string) => ['plan-course', term] as const,
  facts: (term: string, code: string) => ['plan-course', term, code] as const,
  checklist: ['plan-checklist'] as const,
  pinPreviewsOf: (term: string, version: number) => ['plan-preview', term, version] as const,
  pinPreview: (term: string, version: number, section: string) =>
    [...planKeys.pinPreviewsOf(term, version), section] as const,
}

const at = (path: string, term: string) => `${path}?term=${encodeURIComponent(term)}`

export const useTerms = (enabled = true) =>
  useQuery({ queryKey: planKeys.terms, queryFn: () => api<TermList>('/api/terms'), enabled })

export function usePlanView(term: string | undefined) {
  const qc = useQueryClient()
  const key = planKeys.view(term ?? '')
  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const next = await api<PlanView>(at('/api/plan', term ?? ''), { signal })
      const current = qc.getQueryData<PlanView>(key)
      if (current?.version === next.version && replaceEqualDeep(current, next) !== current) {
        resetPinPreviews(qc, next)
      }
      return next
    },
    enabled: !!term,
  })
}

export const electiveOptionsQuery = (term: string, slot: string) => ({
  queryKey: planKeys.electives(term, slot),
  queryFn: () =>
    api<ElectiveOptionsView>(at(`/api/plan/electives/${encodeURIComponent(slot)}`, term)),
})

const courseAt = (route: 'sections' | 'courses', term: string, code: string) =>
  at(`/api/plan/${route}/${encodeURIComponent(code)}`, term)

/** Every bundle of a course's sections, for the picker and for pinning from the grid. */
export const courseSectionsQuery = (term: string, code: string) => ({
  queryKey: planKeys.sections(term, code),
  queryFn: () => api<CourseSections>(courseAt('sections', term, code)),
})

/** A course's facts, prerequisites and verdict, for any course in the data. */
export const courseFactsQuery = (term: string, code: string) => ({
  queryKey: planKeys.facts(term, code),
  queryFn: () => api<CourseFacts>(courseAt('courses', term, code)),
})

function resetPinPreviews(qc: QueryClient, view: PlanView) {
  // A seat or catalog update can change a dry run at the same version. Drop cached answers
  // and restart any open preview, including one whose first request is still in flight.
  const queryKey = planKeys.pinPreviewsOf(view.term.term_id, view.version)
  qc.removeQueries({ queryKey, type: 'inactive' })
  void qc.resetQueries({ queryKey, type: 'active' })
}

/**
 * A plan view the server just sent goes into the cache, so the pane shows it without asking again;
 * the options, section bundles and verdicts that depend on the plan are marked stale.
 */
export function storePlanView(qc: QueryClient, view: PlanView) {
  const term = view.term.term_id
  qc.setQueryData(planKeys.view(term), view)
  resetPinPreviews(qc, view)
  for (const key of [planKeys.electivesOf, planKeys.sectionsOf, planKeys.factsOf]) {
    void qc.invalidateQueries({ queryKey: key(term) })
  }
}

export interface PlanCall {
  route: 'ops' | 'alternatives' | 'select' | 'refresh' | 'repair' | 'finalize' | 'undo'
  body?: Record<string, unknown>
  /** Sends expected_version, defaulting to the cached view's version. */
  versioned?: boolean
  expectedVersion?: number
}

export const planCall = {
  ops: (ops: PlanOp[], expectedVersion?: number): PlanCall => ({
    route: 'ops',
    body: { ops },
    versioned: true,
    expectedVersion,
  }),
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
  /** Seat counts a refresh found moved; empty for every other route. */
  changed: SeatChange[]
  /** The plan had moved on: `view` is the server's current one, not the result of the call. */
  stale: boolean
}

type PlanReply = PlanView | PlanOpsResult | FinalizeResponse | SeatRefresh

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
      const body = call.versioned
        ? { ...call.body, expected_version: call.expectedVersion ?? version }
        : call.body
      try {
        const reply = await api<PlanReply>(path, { method: 'POST', body })
        return {
          view: 'view' in reply ? reply.view : reply,
          results: 'results' in reply ? reply.results : [],
          changed: 'changed' in reply ? reply.changed : [],
          stale: false,
        }
      } catch (error) {
        const conflict = error instanceof ApiError && error.status === 409
        const view = conflict ? (error.body as Partial<PlanConflict> | undefined)?.view : undefined
        if (view) return { view, results: [], changed: [], stale: true }
        throw error
      }
    },
    onSuccess: ({ view }) => storePlanView(qc, view),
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

/** What pinning one section would do to the plan, asked of the server and stored nowhere. */
export const pinPreviewQuery = (
  term: string,
  version: number,
  section: string,
  onStale?: () => void,
) => ({
  queryKey: planKeys.pinPreview(term, version, section),
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const result = await api<PlanOpsResult>(at('/api/plan/preview', term), {
      method: 'POST',
      body: { ops: [{ op: 'pin', section_id: section }], expected_version: version },
      signal,
    })
    // The dry run advances the simulated version only for an applied operation.
    const previewVersion = result.results.some((op) => op.status === 'applied')
      ? version + 1
      : version
    if (result.view.version !== previewVersion) {
      onStale?.()
      throw new Error('The plan changed while the preview was on its way')
    }
    return result
  },
  staleTime: 30_000,
})

/**
 * The section whose pin is being previewed, and what the server answered for it. The answer is
 * cached by plan version and section; leaving a section aborts a request still on its way, and
 * only the answer for the section now asked about is ever returned.
 */
export function usePinPreview(term: string | undefined, version: number | undefined) {
  const qc = useQueryClient()
  const [section, show] = useState<string | null>(null)
  const query = useQuery({
    ...pinPreviewQuery(
      term ?? '',
      version ?? 0,
      section ?? '',
      () => void qc.invalidateQueries({ queryKey: planKeys.view(term ?? '') }),
    ),
    enabled: !!term && version !== undefined && section !== null,
    retry: false,
  })
  const settled = query.fetchStatus === 'idle'
  const preview =
    section === null
      ? null
      : {
          sectionId: section,
          state: settled && query.isSuccess
            ? ({ status: 'ready', data: query.data } as const)
            : settled && query.isError
              ? ({ status: 'error' } as const)
              : ({ status: 'loading' } as const),
        }
  return { preview, show, retry: () => void query.refetch() }
}
