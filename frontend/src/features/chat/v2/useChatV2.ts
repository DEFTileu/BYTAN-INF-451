import { useQuery } from '@tanstack/react-query'

import type { ChatV2 } from '@/api/assistantV2'
import { api } from '@/api/http'
import { keys } from '@/api/queries'

/** The chat with the v2 agent's messages: same URL and cache key as v1, so one request serves both readers. */
export const useChatV2 = (id: string | undefined, enabled: boolean) =>
  useQuery({
    queryKey: keys.chat(id ?? ''),
    queryFn: () => api<ChatV2>(`/api/chats/${id}`),
    enabled: enabled && !!id,
  })
