import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { ApiError, unwrap } from '@/api/client'
import {
  getAdminSettings,
  updateAdminSettings,
  type AdminSettingsRead,
  type AdminSettingsUpdate,
} from '@/api/generated'
import { endSessionIfRejected } from '@/features/auth/session'

export const ADMIN_SETTINGS_QUERY_KEY = ['admin', 'settings'] as const

export function useAdminSettings() {
  const queryClient = useQueryClient()
  return useQuery<AdminSettingsRead, ApiError>({
    queryKey: ADMIN_SETTINGS_QUERY_KEY,
    queryFn: async () => {
      try {
        return await unwrap(getAdminSettings())
      } catch (error) {
        if (error instanceof ApiError) endSessionIfRejected(queryClient, error)
        throw error
      }
    },
    retry: false,
  })
}

/**
 * Optimistic: the cache shows the new value at once and is rolled back if the save fails; either
 * way the query is refetched so the screen ends on what the server holds.
 */
export function useUpdateAdminSettings() {
  const queryClient = useQueryClient()
  return useMutation<
    AdminSettingsRead,
    ApiError,
    AdminSettingsUpdate,
    { previous: AdminSettingsRead | undefined }
  >({
    mutationFn: (body) => unwrap(updateAdminSettings({ body })),
    onMutate: async (body) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_SETTINGS_QUERY_KEY })
      const previous = queryClient.getQueryData<AdminSettingsRead>(ADMIN_SETTINGS_QUERY_KEY)
      if (previous) {
        queryClient.setQueryData(ADMIN_SETTINGS_QUERY_KEY, {
          ...previous,
          sdu_sign_in_open: body.sdu_sign_in_open,
        })
      }
      return { previous }
    },
    onError: (error, _body, context) => {
      queryClient.setQueryData(ADMIN_SETTINGS_QUERY_KEY, context?.previous)
      endSessionIfRejected(queryClient, error)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ADMIN_SETTINGS_QUERY_KEY }),
  })
}
