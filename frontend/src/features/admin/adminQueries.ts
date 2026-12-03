import { api } from '@/api/http'
import type { AdminUser } from '@/api/types'

export const usersKey = ['admin-users'] as const
export const fetchUsers = ({ signal }: { signal: AbortSignal }) =>
  api<AdminUser[]>('/api/admin/users', { signal })
export const windowKey = ['admin-window'] as const
export const windowPath = '/api/admin/registration-window'
