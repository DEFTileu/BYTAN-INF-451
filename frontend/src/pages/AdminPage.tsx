import { AdminSettings } from '@/features/admin/AdminSettings'
import { useAuth } from '@/features/auth/useAuth'
import { NotFoundPage } from '@/pages/NotFoundPage'

/**
 * A non-admin sees the ordinary not-found page, so the route does not advertise that an admin
 * surface exists. The server still enforces `admin_required` on the API itself.
 */
export function AdminPage() {
  const { account } = useAuth()
  if (!account?.is_admin) return <NotFoundPage />

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold text-[var(--color-fg)]">Admin</h1>
      <AdminSettings />
    </div>
  )
}
