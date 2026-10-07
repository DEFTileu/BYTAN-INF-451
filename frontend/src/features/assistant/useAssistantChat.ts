import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ApiError } from '@/api/client'
import {
  streamAssistantChat,
  type AssistantChatRequest,
  type AssistantChatResponse,
} from '@/api/generated'
import { endSessionIfRejected, handleSduSessionExpired } from '@/features/auth/session'

export function useAssistantChat() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [progress, setProgress] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const mutation = useMutation<AssistantChatResponse, ApiError, string | AssistantChatRequest>({
    mutationFn: async (request) => {
      setProgress('Connecting to BYTAN.')
      const abort = new AbortController()
      controller.current = abort
      let transportError: unknown
      try {
        const { stream } = await streamAssistantChat({
          body: typeof request === 'string' ? { message: request } : request,
          signal: abort.signal,
          sseMaxRetryAttempts: 1,
          fetch: async (input, init) => {
            const response = await globalThis.fetch(input, init)
            if (!response.ok) {
              throw new ApiError(response.status, await response.json().catch(() => undefined))
            }
            return response
          },
          onSseError: (error) => {
            transportError = error
          },
        })
        for await (const event of stream) {
          if (event.event === 'status') setProgress(event.message ?? 'Checking your data.')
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
      endSessionIfRejected(queryClient, error)
      if (error.code === 'sdu_session_expired' || error.code === 'sdu_source_disabled') {
        handleSduSessionExpired(navigate, queryClient)
      }
    },
  })
  return { ...mutation, progress }
}
