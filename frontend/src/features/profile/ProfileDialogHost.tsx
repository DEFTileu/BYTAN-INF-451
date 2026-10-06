import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/features/auth/useAuth'
import { ProfileDialog, type ProfileTab } from '@/features/profile/ProfileDialog'
import { ACCOUNT_PANEL_PARAM } from '@/routes/paths'

const TABS: readonly ProfileTab[] = ['profile', 'transcript', 'account', 'studies', 'admin']

/**
 * The pane a `?panel=` value asks for. `settings` is what the account menu's `Settings` item (and
 * any link from before the dialog had panes) says, and it means the first settings pane.
 */
function toTab(param: string | null, isAdmin: boolean): ProfileTab | null {
  if (param === 'settings') return 'account'
  const tab = TABS.find((candidate) => candidate === param) ?? null
  return tab === 'admin' && !isAdmin ? null : tab
}

/**
 * Opens the profile dialog from the URL, over whichever protected screen is showing.
 *
 * The URL is the only state: the account menu's items are `?panel=…` links, switching tabs
 * replaces the entry, and closing removes the param — so Back from an open dialog closes it in one
 * step rather than walking back through every tab visited. `?panel=admin` is ignored for anyone
 * who is not an admin, so the URL alone reveals nothing and no admin request is made.
 */
export function ProfileDialogHost() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { account } = useAuth()
  const isAdmin = account?.is_admin === true
  const tab = toTab(searchParams.get(ACCOUNT_PANEL_PARAM), isAdmin)

  if (!tab) return null

  return (
    <ProfileDialog
      tab={tab}
      isAdmin={isAdmin}
      onTabChange={(next) =>
        setSearchParams(
          (params) => {
            params.set(ACCOUNT_PANEL_PARAM, next)
            return params
          },
          { replace: true },
        )
      }
      onClose={() =>
        setSearchParams(
          (params) => {
            params.delete(ACCOUNT_PANEL_PARAM)
            return params
          },
          { replace: true },
        )
      }
    />
  )
}
