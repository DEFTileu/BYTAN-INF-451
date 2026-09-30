import { CircleCheck } from 'lucide-react'

import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { Switch } from '@/components/ui/Switch'
import { useAdminSettings, useUpdateAdminSettings } from '@/features/admin/useAdminSettings'

export function AdminSettings() {
  const query = useAdminSettings()
  const update = useUpdateAdminSettings()

  if (query.isPending) {
    return (
      <div aria-busy="true" aria-label="Loading admin settings" className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (query.isError) {
    const forbidden = query.error.status === 403
    return (
      <Alert
        tone="danger"
        title={forbidden ? 'Admin access required' : 'Could not load the admin settings'}
        action={
          forbidden ? undefined : (
            <Button type="button" variant="secondary" size="sm" onClick={() => query.refetch()}>
              Try again
            </Button>
          )
        }
      >
        {forbidden
          ? 'Your account is not an administrator.'
          : query.error.message || 'Something went wrong. Try again.'}
      </Alert>
    )
  }

  const settings = query.data
  const liveUnavailable = settings.data_source !== 'live' || !settings.sdu_key_configured

  return (
    <div className="space-y-6">
      <section aria-labelledby="sdu-toggle-label" className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="sdu-toggle-label" className="text-base font-semibold text-[var(--color-fg)]">
              SDU sign-in open to students
            </h2>
            <p id="sdu-toggle-hint" className="text-sm text-[var(--color-fg-muted)]">
              Admins can always sign in, whatever this is set to.
            </p>
          </div>
          <Switch
            checked={settings.sdu_sign_in_open}
            disabled={update.isPending}
            aria-labelledby="sdu-toggle-label"
            aria-describedby="sdu-toggle-hint"
            onClick={() => update.mutate({ sdu_sign_in_open: !settings.sdu_sign_in_open })}
          />
        </div>

        {update.isPending ? (
          <p className="text-sm text-[var(--color-fg-muted)]">Saving…</p>
        ) : update.isSuccess ? (
          <p className="flex items-center gap-1.5 text-sm text-[var(--color-success)]">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            Saved
          </p>
        ) : null}
        <p className="sr-only" role="status">
          {update.isSuccess ? 'Saved' : ''}
        </p>

        {update.isError ? (
          <Alert tone="danger" title="Could not save the setting">
            {update.error.status === 403
              ? 'Your account is not an administrator.'
              : update.error.message || 'Something went wrong. Try again.'}
          </Alert>
        ) : null}

        {liveUnavailable ? (
          <Alert tone="warning" title="The toggle has no effect yet">
            Live SDU is disabled by the deployment; the toggle has no effect until the server
            enables it.
          </Alert>
        ) : null}
      </section>

      <section aria-labelledby="deployment-heading" className="space-y-3">
        <h2 id="deployment-heading" className="text-base font-semibold text-[var(--color-fg)]">
          Deployment status
        </h2>
        <dl className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)] text-sm">
          <div className="flex justify-between gap-4 p-3">
            <dt className="text-[var(--color-fg-muted)]">Data source</dt>
            <dd className="font-medium">{settings.data_source === 'live' ? 'Live' : 'Fixture'}</dd>
          </div>
          <div className="flex justify-between gap-4 p-3">
            <dt className="text-[var(--color-fg-muted)]">SDU key configured</dt>
            <dd className="font-medium">{settings.sdu_key_configured ? 'Yes' : 'No'}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
