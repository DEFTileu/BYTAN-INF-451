import { Navigate, useLocation } from 'react-router-dom'

import { ACCOUNT_PANEL_PARAM, DEFAULT_AUTHENTICATED_PATH } from '@/routes/paths'

/**
 * Sends a retired URL to `/`, keeping its query string. With `panel`, it also opens that account
 * dialog pane, so `/profile`, `/settings` and `/admin` land on the pane they used to show.
 */
export function RedirectHome({ panel }: { panel?: string }) {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  if (panel) params.set(ACCOUNT_PANEL_PARAM, panel)
  const query = params.toString()
  return <Navigate to={`${DEFAULT_AUTHENTICATED_PATH}${query ? `?${query}` : ''}`} replace />
}
