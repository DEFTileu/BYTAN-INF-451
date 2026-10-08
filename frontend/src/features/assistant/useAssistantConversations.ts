import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { ApiError, unwrap } from '@/api/client'
import {
  createAssistantConversation,
  deleteAssistantConversation,
  getAssistantConversation,
  listAssistantConversations,
  type AssistantConversationSummary,
  type AssistantConversationList,
  type AssistantDraftRead,
  type AssistantTurnRequest,
} from '@/api/generated'
import { useAssistantChat, type PersistentChatRequest } from '@/features/assistant/useAssistantChat'
import { endSessionIfRejected, handleSduSessionExpired } from '@/features/auth/session'

export function useAssistantConversations(accountId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const navigate = useNavigate()
  const chat = useAssistantChat(accountId)
  const mounted = useRef(true)
  const retryRequest = useRef<PersistentChatRequest | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const listKey = ['assistant-conversations', accountId] as const
  const list = useInfiniteQuery({
    queryKey: listKey,
    enabled: enabled && Boolean(accountId),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      unwrap(listAssistantConversations({ query: { offset: pageParam }, signal })),
    getNextPageParam: (page) => page.next_offset ?? undefined,
    staleTime: 0,
    retry: false,
  })
  const summaries = list.data?.pages.flatMap((page) => page.items) ?? []
  const activeId =
    search.get('chat') ??
    summaries.find((item) => item.draft_id === search.get('draft'))?.id ??
    (search.has('draft') ? undefined : summaries[0]?.id)
  const historyKey = ['assistant-conversation', accountId, activeId] as const
  const history = useInfiniteQuery({
    queryKey: historyKey,
    enabled: enabled && Boolean(accountId && activeId),
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        getAssistantConversation({
          path: { conversation_id: activeId ?? '' },
          query: { before: pageParam },
          signal,
        }),
      ),
    getNextPageParam: (page) => page.next_before ?? undefined,
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.pages[0]?.turns.some((turn) => turn.status === 'pending') ? 3000 : false,
  })
  const conversation = history.data?.pages[0]
  const turns =
    history.data?.pages
      .slice()
      .reverse()
      .flatMap((page) => page.turns) ?? []
  const summary = conversation ?? summaries.find((item) => item.id === activeId)
  useEffect(() => {
    if (!enabled || !summary || search.get('chat')) return
    setSearch(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('chat', summary.id)
        next.set('draft', summary.draft_id)
        return next
      },
      { replace: true },
    )
  }, [enabled, summary, search, setSearch])
  function select(item: AssistantConversationSummary) {
    retryRequest.current = null
    chat.reset()
    setSearch((current) => {
      const next = new URLSearchParams(current)
      next.set('chat', item.id)
      next.set('draft', item.draft_id)
      return next
    })
  }
  const create = useMutation({
    mutationFn: (draft: AssistantDraftRead) =>
      unwrap(createAssistantConversation({ body: { draft_id: draft.id } })),
    onSuccess: (item) => {
      if (!mounted.current) return
      select(item)
      void queryClient.invalidateQueries({ queryKey: listKey })
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const result = await deleteAssistantConversation({ path: { conversation_id: id } })
      if (!result.response?.ok) throw new ApiError(result.response?.status ?? 500, result.error)
    },
    onSuccess: (_, id) => {
      if (!mounted.current) return
      queryClient.removeQueries({ queryKey: ['assistant-conversation', accountId, id] })
      queryClient.setQueryData<InfiniteData<AssistantConversationList>>(listKey, (current) =>
        current
          ? {
              ...current,
              pages: current.pages.map((page) => ({
                ...page,
                items: page.items.filter((item) => item.id !== id),
              })),
            }
          : current,
      )
      if (activeId === id) {
        retryRequest.current = null
        chat.reset()
        setSearch(
          (current) => {
            const next = new URLSearchParams(current)
            next.delete('chat')
            next.delete('draft')
            return next
          },
          { replace: true },
        )
      }
      void queryClient.invalidateQueries({ queryKey: listKey })
    },
  })
  const error = create.error ?? remove.error ?? history.error ?? list.error
  useEffect(() => {
    if (error instanceof ApiError) {
      endSessionIfRejected(queryClient, error)
      if (error.code === 'sdu_session_expired' || error.code === 'sdu_source_disabled')
        handleSduSessionExpired(navigate, queryClient)
    }
  }, [error, queryClient, navigate])
  async function send(
    message: string,
    draft: AssistantDraftRead,
    payload: Omit<AssistantTurnRequest, 'revision' | 'request_id' | 'message'> = {},
  ) {
    const item = summary?.draft_id === draft.id ? summary : await create.mutateAsync(draft)
    if (!mounted.current) throw new ApiError(499, undefined)
    let revision = item.revision
    const latest = turns.at(-1)
    const existing =
      latest?.message === message &&
      latest.status !== 'completed' &&
      (latest.action ?? 'message') === (payload.action ?? 'message') &&
      JSON.stringify(latest.answer ?? null) === JSON.stringify(payload.answer ?? null)
        ? latest
        : undefined
    const previous = retryRequest.current
    if (
      !previous ||
      previous.conversationId !== item.id ||
      previous.turn.message !== message ||
      (previous.turn.action ?? 'message') !== (payload.action ?? 'message') ||
      JSON.stringify(previous.turn.answer ?? null) !== JSON.stringify(payload.answer ?? null)
    ) {
      retryRequest.current = {
        conversationId: item.id,
        turn: {
          ...payload,
          message,
          revision,
          request_id: existing?.request_id ?? crypto.randomUUID(),
        },
      }
    } else {
      const fresh = await unwrap(getAssistantConversation({ path: { conversation_id: item.id } }))
      revision = fresh.revision
      retryRequest.current = { ...previous, turn: { ...previous.turn, revision } }
    }
    const submission = retryRequest.current
    setRefreshing(true)
    try {
      const result = await chat.mutateAsync(submission)
      retryRequest.current = null
      return result
    } finally {
      if (mounted.current) {
        try {
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: ['assistant-conversation', accountId, item.id],
            }),
            queryClient.invalidateQueries({ queryKey: listKey }),
            queryClient.invalidateQueries({ queryKey: ['assistant-draft', accountId, draft.id] }),
          ])
        } finally {
          if (mounted.current) setRefreshing(false)
        }
      }
    }
  }
  return {
    chat,
    summaries,
    activeId,
    draftId: summary?.draft_id,
    turns,
    error,
    loading: list.isLoading || history.isLoading,
    busy: create.isPending || remove.isPending || refreshing,
    pendingTurn: turns.some((turn) => turn.status === 'pending'),
    select,
    create: create.mutateAsync,
    send,
    remove: () => (activeId ? remove.mutateAsync(activeId) : Promise.resolve()),
    loadOlder: () => history.fetchNextPage(),
    hasOlder: history.hasNextPage,
    loadMore: () => list.fetchNextPage(),
    hasMore: list.hasNextPage,
    retry: () => {
      void list.refetch()
      void history.refetch()
      create.reset()
      remove.reset()
    },
  }
}
