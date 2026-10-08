import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, unwrap } from '@/api/client'
import {
  buildAssistantDraft,
  checkAssistantDraft,
  createAssistantDraft,
  getAssistantDraft,
  listAssistantDrafts,
  updateAssistantDraft,
  type AssistantDraftRead,
  type AssistantDraftUpdate,
  type AssistantDraftList,
  type BuildTimetableResponse,
} from '@/api/generated'
import { endSessionIfRejected, handleSduSessionExpired } from '@/features/auth/session'

type Operation =
  | { kind: 'create'; activate?: boolean }
  | { kind: 'save'; draft: AssistantDraftRead; update: Omit<AssistantDraftUpdate, 'revision'> }
  | { kind: 'check'; draft: AssistantDraftRead }
  | { kind: 'build'; draft: AssistantDraftRead }

export function useAssistantDraft(
  accountId: string | undefined,
  enabled: boolean,
  conversationDraftId?: string,
) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const listKey = ['assistant-drafts', accountId] as const
  const lastOperation = useRef<Operation | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [lastBuilt, setLastBuilt] = useState<{
    draft: AssistantDraftRead
    alternatives: BuildTimetableResponse
  }>()
  const list = useQuery<AssistantDraftList, ApiError>({
    queryKey: listKey,
    enabled: enabled && Boolean(accountId),
    retry: false,
    queryFn: ({ signal }) => unwrap(listAssistantDrafts({ signal })),
    staleTime: 30_000,
  })
  const activeId = conversationDraftId ?? search.get('draft') ?? list.data?.items[0]?.id
  const draftKey = ['assistant-draft', accountId, activeId] as const
  const query = useQuery<AssistantDraftRead, ApiError>({
    queryKey: draftKey,
    enabled: enabled && Boolean(accountId && activeId),
    retry: false,
    queryFn: ({ signal }) =>
      unwrap(getAssistantDraft({ path: { draft_id: activeId ?? '' }, signal })),
    staleTime: 30_000,
  })
  function switchDraft(id: string) {
    setSearch((current) => {
      const next = new URLSearchParams(current)
      next.set('draft', id)
      return next
    })
  }
  function handleError(error: ApiError) {
    endSessionIfRejected(queryClient, error)
    if (error.code === 'sdu_session_expired' || error.code === 'sdu_source_disabled')
      handleSduSessionExpired(navigate, queryClient)
  }
  const mutation = useMutation<
    { draft: AssistantDraftRead; alternatives?: BuildTimetableResponse },
    ApiError,
    Operation
  >({
    mutationFn: async (operation) => {
      lastOperation.current = operation
      if (operation.kind === 'create')
        return {
          draft: await unwrap(
            createAssistantDraft({
              body: { title: `Semester plan ${(list.data?.items.length ?? 0) + 1}` },
            }),
          ),
        }
      const path = { draft_id: operation.draft.id }
      if (operation.kind === 'save')
        return {
          draft: await unwrap(
            updateAssistantDraft({
              path,
              body: { ...operation.update, revision: operation.draft.revision },
            }),
          ),
        }
      if (operation.kind === 'check') return { draft: await unwrap(checkAssistantDraft({ path })) }
      return unwrap(
        buildAssistantDraft({ path, body: { revision: operation.draft.revision, limit: 5 } }),
      )
    },
    onSuccess: ({ draft, alternatives }, operation) => {
      if (!mounted.current) return
      queryClient.setQueryData(['assistant-draft', accountId, draft.id], draft)
      void queryClient.invalidateQueries({ queryKey: listKey })
      if (operation.kind === 'create' && operation.activate !== false) switchDraft(draft.id)
      if (alternatives) setLastBuilt({ draft, alternatives })
    },
    onError: (error) => {
      if (mounted.current) handleError(error)
    },
  })
  const error = mutation.error ?? query.error ?? list.error
  const sessionError = query.error ?? list.error
  useEffect(() => {
    if (!sessionError) return
    endSessionIfRejected(queryClient, sessionError)
    if (sessionError.code === 'sdu_session_expired' || sessionError.code === 'sdu_source_disabled')
      handleSduSessionExpired(navigate, queryClient)
  }, [sessionError, navigate, queryClient])
  async function ensureDraft() {
    if (query.data) return query.data
    if (activeId) return unwrap(getAssistantDraft({ path: { draft_id: activeId } }))
    return (await mutation.mutateAsync({ kind: 'create' })).draft
  }
  return {
    summaries: list.data?.items ?? [],
    activeId,
    draft: query.data,
    lastBuilt,
    loading: list.isLoading || query.isLoading,
    busy: mutation.isPending,
    operation: mutation.variables?.kind,
    error,
    switchDraft: (id: string) => {
      mutation.reset()
      switchDraft(id)
    },
    create: (activate = true) => mutation.mutateAsync({ kind: 'create', activate }),
    ensureDraft,
    save: (draft: AssistantDraftRead, update: Omit<AssistantDraftUpdate, 'revision'>) =>
      mutation.mutateAsync({ kind: 'save', draft, update }),
    check: (draft: AssistantDraftRead) => mutation.mutateAsync({ kind: 'check', draft }),
    build: (draft: AssistantDraftRead) => mutation.mutateAsync({ kind: 'build', draft }),
    retry: () => {
      if (mutation.error?.status === 409) {
        mutation.reset()
        void query.refetch()
        return
      }
      if (mutation.error && lastOperation.current) {
        mutation.mutate(lastOperation.current)
        return
      }
      void list.refetch()
      void query.refetch()
    },
  }
}
