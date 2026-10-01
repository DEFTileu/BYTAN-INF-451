import { ApiError } from '@/api/client'
import type { AccountRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { SettingsSection } from '@/features/account/SettingsSection'
import { useAccountStudies } from '@/features/account/useAccountStudies'

const SOURCE_NOTE = 'From SDU Platform'

function ReadOnlyValues({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="space-y-3">
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-sm text-[var(--color-fg-muted)]">{label}</dt>
          <dd className="text-base text-[var(--color-fg)]">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** An SDU account's name, as SDU sends it: the whole `fullname` arrives as the first name. */
export function SduNameSection({ account }: { account: AccountRead }) {
  const name = [account.first_name, account.last_name].filter(Boolean).join(' ')
  return (
    <SettingsSection id="name" title="Name" description={SOURCE_NOTE}>
      <ReadOnlyValues rows={[{ label: 'Name', value: name || 'Not provided by SDU Platform' }]} />
    </SettingsSection>
  )
}

/** The sign-in address comes from SDU too, so there is nothing to change and no password to ask. */
export function SduEmailSection({ account }: { account: AccountRead }) {
  return (
    <SettingsSection id="email" title="Email" description={SOURCE_NOTE}>
      <ReadOnlyValues rows={[{ label: 'Email', value: account.email }]} />
    </SettingsSection>
  )
}

export function SduStudiesSection() {
  const { data, isPending, error, refetch } = useAccountStudies()

  return (
    <SettingsSection id="studies" title="Studies" description={SOURCE_NOTE}>
      <p className="sr-only" role="status">
        {isPending ? 'Loading your program and year' : ''}
      </p>
      {isPending ? (
        <div className="space-y-3" aria-hidden="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-1/2" />
        </div>
      ) : error ? (
        <Alert
          tone="danger"
          title="Could not load your program and year"
          action={
            !(error instanceof ApiError) || error.retryable ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {error instanceof ApiError ? error.message : 'Something went wrong. Try again.'}
        </Alert>
      ) : data ? (
        <ReadOnlyValues
          rows={[
            { label: 'Program', value: data.program ?? 'Not provided by SDU Platform' },
            { label: 'Year of study', value: String(data.year) },
            ...(data.credit_limit === null
              ? []
              : [{ label: 'Credit limit', value: `${data.credit_limit} credits per semester` }]),
          ]}
        />
      ) : (
        <p className="text-sm text-[var(--color-fg-muted)]">
          SDU Platform has not provided your program and year yet.
        </p>
      )}
    </SettingsSection>
  )
}
