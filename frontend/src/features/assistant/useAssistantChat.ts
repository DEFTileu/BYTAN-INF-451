import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'

import { ApiError, unwrap } from '@/api/client'
import { chatWithAssistant, type AssistantChatResponse } from '@/api/generated'
import { endSessionIfRejected, handleSduSessionExpired } from '@/features/auth/session'

export function useAssistantChat() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  return useMutation<AssistantChatResponse, ApiError, string>({
    mutationFn: (message) => unwrap(chatWithAssistant({ body: { message } })),
    onError: (error) => {
      endSessionIfRejected(queryClient, error)
      if (error.code === 'sdu_session_expired' || error.code === 'sdu_source_disabled') {
        handleSduSessionExpired(navigate, queryClient)
      }
    },
  })
}
