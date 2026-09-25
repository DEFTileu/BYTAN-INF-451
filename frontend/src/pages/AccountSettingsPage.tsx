import { ArrowLeft, Settings } from 'lucide-react'
import { Fragment } from 'react'
import { Link } from 'react-router-dom'

import { EmailSection } from '@/features/account/EmailSection'
import { NameSection } from '@/features/account/NameSection'
import { PasswordSection } from '@/features/account/PasswordSection'
import { StudiesSection } from '@/features/account/StudiesSection'
import { useAuth } from '@/features/auth/useAuth'
import { ASSISTANT_PATH } from '@/routes/paths'

import '@/styles/workspace.css'
import './AccountSettingsPage.css'

/**
 * Account settings — spec: docs/design/account-settings.md.
 *
 * A workspace surface beside `/profile` and `/assistant`, reached from the same account menu, so
 * it shares their floating island and carries its own way back.
 *
 * Four independent forms, each with its own `Save`: name and studies need only the session, email
 * and password need the current password, and each is its own request that can fail on its own. A
 * global save would couple them into a half-applied state the UI could not honestly explain. The
 * page owns composition only — every rule lives in its section.
 */
export function AccountSettingsPage() {
  const { account } = useAuth()

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--color-bg)] p-2 sm:p-3">
      {/* The same ambient wash as the assistant and the profile, so the three read as one place. */}
      <div
        className="pointer-events-none absolute -left-24 -top-32 size-[30rem] rounded-full bg-[var(--color-primary)]/16 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-0 size-[34rem] rounded-full bg-[var(--color-info)]/12 blur-3xl"
        aria-hidden="true"
      />

      <div className="settings-workspace">
        <section className="workspace-island settings-island" aria-labelledby="settings-heading">
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/45 px-3 sm:px-5">
            {/* A link to the assistant, not `history.back()`: a deep link or a reload after a save
                would leave a history-based control pointing nowhere. */}
            <Link
              to={ASSISTANT_PATH}
              aria-label="Back to the registration assistant"
              className="workspace-icon shrink-0 text-[var(--color-fg-muted)]"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </Link>
            <Settings
              className="hidden size-5 shrink-0 text-[var(--color-primary)] sm:block"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h1
                id="settings-heading"
                className="truncate text-sm font-semibold text-[var(--color-fg)]"
              >
                Account settings
              </h1>
              {/* Dropped below `sm` for the reason `ProfilePage` gives: at 375px it would truncate
                  mid-sentence. */}
              <p className="hidden truncate text-xs text-[var(--color-fg-muted)] sm:block">
                Changes apply to BYTAN only · BYTAN never signs in to the SDU portal for you
              </p>
            </div>
          </header>

          <div className="min-h-0 flex-1 divide-y divide-[var(--color-border)] overflow-y-auto p-3 sm:p-5">
            {/* `ProtectedRoute` only renders this once the session has resolved, so `account` is
                present; the guard exists for the type. The sections are keyed by the account:
                each seeds its fields from the session once, so a different account must mount
                fresh forms rather than inherit the previous one's values. */}
            {account ? (
              <Fragment key={account.id}>
                <NameSection account={account} />
                <EmailSection account={account} />
                <PasswordSection />
                <StudiesSection />
              </Fragment>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  )
}
