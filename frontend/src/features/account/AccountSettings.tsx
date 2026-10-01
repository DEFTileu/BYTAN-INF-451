import { Fragment } from 'react'

import { EmailSection } from '@/features/account/EmailSection'
import { NameSection } from '@/features/account/NameSection'
import {
  SduEmailSection,
  SduNameSection,
  SduStudiesSection,
} from '@/features/account/SduProfileSections'
import { StudiesSection } from '@/features/account/StudiesSection'
import { useAuth } from '@/features/auth/useAuth'

/** The settings panes of the profile dialog. `account` is who you are; `studies` stands alone. */
export type SettingsPane = 'account' | 'studies'

/**
 * Account settings — spec: docs/design/account-settings.md.
 *
 * Three independent forms, each with its own `Save`: name and studies need only the session, email
 * needs the current password, and each is its own request that can fail on its own. A global save
 * would couple them into a half-applied state the UI could not honestly explain. An SDU account's
 * name, email and studies come from SDU Platform, so it gets read-only values instead. This owns
 * composition only — every rule lives in its section.
 *
 * The profile dialog shows one `pane` at a time (name and email share `account`). Without a
 * `pane`, all of them render in order.
 */
export function AccountSettings({ pane }: { pane?: SettingsPane }) {
  const { account } = useAuth()
  const shows = (which: SettingsPane) => pane === undefined || pane === which
  const fromSdu = account?.profile_editable === false || account?.profile_source === 'sdu_platform'

  return (
    <div className="divide-y divide-[var(--color-border)]">
      {/* `ProtectedRoute` only mounts the dialog once the session has resolved, so `account` is
          present; the guard exists for the type. The sections are keyed by the account: each
          seeds its fields from the session once, so a different account must mount fresh forms
          rather than inherit the previous one's values. */}
      {account ? (
        <Fragment key={account.id}>
          {shows('account') ? (
            <>
              {fromSdu ? <SduNameSection account={account} /> : <NameSection account={account} />}
              {fromSdu ? <SduEmailSection account={account} /> : <EmailSection account={account} />}
            </>
          ) : null}
          {shows('studies') ? fromSdu ? <SduStudiesSection /> : <StudiesSection /> : null}
        </Fragment>
      ) : null}
    </div>
  )
}
