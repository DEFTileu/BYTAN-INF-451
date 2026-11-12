import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ApiError } from '@/api/client'
import {
  streamAssistantChat,
  streamAssistantTurn,
  type AssistantChatRequest,
  type AssistantChatResponse,
  type AssistantTurnRequest,
} from '@/api/generated'
import { browserLanguage, guidedCopy, localizedServerStatus } from '@/features/assistant/guidedCopy'
import { endSessionIfRejected, handleSduSessionExpired } from '@/features/auth/session'

export type PersistentChatRequest = { conversationId: string; turn: AssistantTurnRequest }

export function useAssistantChat(accountId?: string) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [progress, setProgress] = useState('')
  const controller = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      controller.current?.abort()
    }
  }, [])

  const mutation = useMutation<
    AssistantChatResponse,
    ApiError,
    string | AssistantChatRequest | PersistentChatRequest
  >({
    mutationFn: async (request) => {
      const language =
        typeof request !== 'string' && 'conversationId' in request
          ? (request.turn.language ?? browserLanguage())
          : browserLanguage()
      const copy = guidedCopy(language)
      setProgress(copy.connecting)
      const abort = new AbortController()
      controller.current = abort
      let transportError: unknown
      try {
        const options = {
          signal: abort.signal,
          sseMaxRetryAttempts: 1,
          fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
            const response = await globalThis.fetch(input, init)
            if (!response.ok) {
              throw new ApiError(response.status, await response.json().catch(() => undefined))
            }
            return response
          },
          onSseError: (error: unknown) => {
            transportError = error
          },
        }
        const { stream } = await (typeof request !== 'string' && 'conversationId' in request
          ? streamAssistantTurn({
              ...options,
              path: { conversation_id: request.conversationId },
              body: request.turn,
            })
          : streamAssistantChat({
              ...options,
              body: typeof request === 'string' ? { message: request } : request,
            }))
        for await (const event of stream) {
          if (event.event === 'status')
            setProgress(
              event.message ? localizedServerStatus(event.message, language) : copy.checking,
            )
          if (event.event === 'error') {
            throw new ApiError(event.http_status ?? 500, { error: event.error })
          }
          if (event.event === 'result' && event.result) return event.result
        }
        if (transportError instanceof ApiError) throw transportError
        throw new ApiError(503, {
          error: {
            code: 'stream_interrupted',
            message: 'The response was interrupted. Please retry.',
          },
        })
      } finally {
        abort.abort()
        controller.current = null
        setProgress('')
      }
    },
    onError: (error) => {
      if (!mounted.current) return
      const currentAccount = queryClient.getQueryData<{ id: string }>(['auth', 'account'])
      if (accountId && currentAccount?.id !== accountId) return
      endSessionIfRejected(queryClient, error)
      if (error.code === 'sdu_session_expired' || error.code === 'sdu_source_disabled') {
        handleSduSessionExpired(navigate, queryClient)
      }
    },
  })
  return { ...mutation, progress }
}
