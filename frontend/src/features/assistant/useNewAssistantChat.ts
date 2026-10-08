import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import type { AssistantConversationSummary, AssistantDraftRead } from '@/api/generated'

export function useNewAssistantChat({
  createDraft,
  createConversation,
  onCreated,
}: {
  createDraft: () => Promise<{ draft: AssistantDraftRead }>
  createConversation: (draft: AssistantDraftRead) => Promise<AssistantConversationSummary>
  onCreated: () => void
}) {
  const pendingDraft = useRef<AssistantDraftRead | null>(null)
  const creating = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const mutation = useMutation({
    mutationFn: async () => {
      // A successful first step must survive a failed conversation request for an idempotent retry.
      pendingDraft.current ??= (await createDraft()).draft
      return createConversation(pendingDraft.current)
    },
    onSuccess: () => {
      pendingDraft.current = null
      if (mounted.current) onCreated()
    },
    onSettled: () => {
      creating.current = false
    },
  })
  return {
    ...mutation,
    start: () => {
      if (creating.current) return
      creating.current = true
      mutation.mutate()
    },
  }
}
