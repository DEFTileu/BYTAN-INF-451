import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/api/http'
import type {
  Chat,
  ChatCreate,
  ChatSummary,
  Course,
  Me,
  MeUpdate,
  Preferences,
  Profile,
  SavedPlan,
  SignInMethods,
} from '@/api/types'
import { ME_KEY } from '@/features/auth/AuthProvider'

export const keys = {
  profile: ['profile'] as const,
  courses: ['courses'] as const,
  chats: ['chats'] as const,
  chat: (id: string) => ['chat', id] as const,
  methods: ['auth-methods'] as const,
}

export const useSignInMethods = () =>
  useQuery({
    queryKey: keys.methods,
    queryFn: () => api<SignInMethods>('/api/auth/methods'),
    staleTime: Infinity,
  })

export const useProfile = () =>
  useQuery({ queryKey: keys.profile, queryFn: () => api<Profile>('/api/me/profile') })

/** The whole catalog, loaded once; the timetable reads titles and seats from it. */
export const useCourses = () =>
  useQuery({
    queryKey: keys.courses,
    queryFn: () => api<Course[]>('/api/courses'),
    staleTime: 5 * 60_000,
  })

export const useChats = () =>
  useQuery({ queryKey: keys.chats, queryFn: () => api<ChatSummary[]>('/api/chats') })

export const useChat = (id: string | undefined) =>
  useQuery({
    queryKey: keys.chat(id ?? ''),
    queryFn: () => api<Chat>(`/api/chats/${id}`),
    enabled: !!id,
  })

export function useSignIn(mode: 'login' | 'register') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api<Me>(`/api/auth/${mode}`, { method: 'POST', body }),
    onSuccess: (me) => qc.setQueryData(ME_KEY, me),
  })
}

export function useSignOut() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      // Not qc.clear(): it detaches the ['me'] observer and the signed-out screen never renders.
      qc.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] })
      qc.setQueryData(ME_KEY, null)
    },
  })
}

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: MeUpdate) => api<Me>('/api/me', { method: 'PATCH', body }),
    onSuccess: (me) => {
      qc.setQueryData(ME_KEY, me)
      void qc.invalidateQueries({ queryKey: keys.profile })
    },
  })
}

export function useUpdatePreferences() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Preferences) =>
      api<Preferences>('/api/me/preferences', { method: 'PUT', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.profile }),
  })
}

export function useCreateChat() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: ChatCreate | undefined) => {
      const chat = await api<Chat>('/api/chats', { method: 'POST', body: body ?? {} })
      if (body?.isolated_plan && chat.isolated_plan !== true) {
        throw new Error('The server did not confirm an isolated plan')
      }
      return chat
    },
    onSuccess: (chat) => {
      qc.setQueryData(keys.chat(chat.id), chat)
      void qc.invalidateQueries({ queryKey: keys.chats })
    },
  })
}

export function useRenameChat() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      api<ChatSummary>(`/api/chats/${id}`, { method: 'PATCH', body: { title } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.chats }),
  })
}

export function useDeleteChat() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<void>(`/api/chats/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.chats }),
  })
}

export function useSavePlan(chatId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (variantId: string) =>
      api<SavedPlan>(`/api/chats/${chatId}/plan`, {
        method: 'PUT',
        body: { variant_id: variantId },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.chat(chatId) })
      void qc.invalidateQueries({ queryKey: keys.chats })
    },
  })
}
