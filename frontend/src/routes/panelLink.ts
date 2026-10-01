import { ACCOUNT_PANEL_PARAM } from '@/routes/paths'

/**
 * A search-only link that opens the profile dialog on `panel` *without* dropping the rest of the
 * current query. `?panel=…` alone would replace it — on `/?foo=bar` the screen behind
 * the dialog would lose that query, and closing the dialog would not bring it back.
 */
export function panelLink(currentSearch: string, panel: string): string {
  const params = new URLSearchParams(currentSearch)
  params.set(ACCOUNT_PANEL_PARAM, panel)
  return `?${params.toString()}`
}
