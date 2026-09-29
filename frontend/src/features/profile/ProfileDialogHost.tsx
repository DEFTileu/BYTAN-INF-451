import { useSearchParams } from 'react-router-dom'

import { ProfileDialog, type ProfileTab } from '@/features/profile/ProfileDialog'
import { ACCOUNT_PANEL_PARAM } from '@/routes/paths'

const TABS: readonly ProfileTab[] = ['profile', 'account', 'password', 'studies']

/**
 * The pane a `?panel=` value asks for. `settings` is what the account menu's `Settings` item (and
 * any link from before the dialog had panes) says, and it means the first settings pane.
 */
function toTab(param: string | null): ProfileTab | null {
  if (param === 'settings') return 'account'
  return TABS.find((tab) => tab === param) ?? null
}

/**
 * Opens the profile dialog from the URL, over whichever protected screen is showing.
 *
 * The URL is the only state: the account menu's items are `?panel=…` links, switching tabs
 * replaces the entry, and closing removes the param — so Back from an open dialog closes it in one
 * step rather than walking back through every tab visited.
 */
export function ProfileDialogHost() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = toTab(searchParams.get(ACCOUNT_PANEL_PARAM))

  if (!tab) return null

  return (
    <ProfileDialog
      tab={tab}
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
