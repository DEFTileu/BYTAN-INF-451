import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/api/http'
import { planKeys } from '@/api/plan'
import { keys } from '@/api/queries'
import type { AdminUser, DemoDataMode } from '@/api/types'
import { ME_KEY } from '@/features/auth/AuthProvider'

export const usersKey = ['admin-users'] as const
export const fetchUsers = ({ signal }: { signal: AbortSignal }) =>
  api<AdminUser[]>('/api/admin/users', { signal })
export const windowKey = ['admin-window'] as const
export const windowPath = '/api/admin/registration-window'
export const demoDataKey = ['admin-demo-data'] as const
export const demoDataPath = '/api/admin/demo-data'
export const adminCatalogKey = ['admin-courses'] as const

export function useDemoDataMode() {
  const qc = useQueryClient()
  const state = useQuery({
    queryKey: demoDataKey,
    queryFn: ({ signal }) => api<DemoDataMode>(demoDataPath, { signal }),
  })
  const change = useMutation({
    mutationFn: (body: DemoDataMode) => api<DemoDataMode>(demoDataPath, { method: 'PUT', body }),
    onSuccess: async (result) => {
      await qc.cancelQueries({ queryKey: demoDataKey })
      qc.setQueryData(demoDataKey, result)
      qc.removeQueries({ queryKey: ['plan'] })
      qc.removeQueries({ queryKey: ['plan-course'] })
      qc.removeQueries({ queryKey: ['plan-electives'] })
      qc.removeQueries({ queryKey: ['plan-sections'] })
      qc.removeQueries({ queryKey: ['plan-preview'] })
      qc.removeQueries({ queryKey: planKeys.terms })
      void qc.invalidateQueries({ queryKey: adminCatalogKey })
      void qc.invalidateQueries({ queryKey: ME_KEY })
      void qc.invalidateQueries({ queryKey: keys.profile })
      void qc.invalidateQueries({ queryKey: keys.courses })
      void qc.invalidateQueries({ queryKey: ['catalog'] })
    },
  })
  return { state, change }
}
