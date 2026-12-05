import { cn } from '@/lib/cn'

import { ReadError, card, eyebrow } from './AdminShell'
import { useDemoDataMode } from './adminQueries'
import type { AdminCopy } from './strings'

function ToggleSwitch({
  checked,
  disabled,
  label,
  onToggle,
  compact = false,
}: {
  checked: boolean
  disabled: boolean
  label: string
  onToggle: () => void
  compact?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        'press inline-flex min-w-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60',
        compact ? 'min-h-9' : 'min-h-11',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative inline-flex h-7 w-12 items-center rounded-full p-0.5 transition-colors',
          checked ? 'bg-accent' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'block h-6 w-6 rounded-full bg-surface shadow-sm transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </span>
    </button>
  )
}

/** Compact feature toggle for the admin overview bar. */
export function DemoDataPill({ t }: { t: AdminCopy }) {
  const { state, change } = useDemoDataMode()
  if (state.isPending) {
    return (
      <div
        className={cn(
          card,
          'flex items-center gap-2 self-start rounded-full px-4 py-1.5 text-sm text-fg-muted',
        )}
      >
        <span role="status" className="inline-flex min-h-9 items-center">
          {t.loading}
        </span>
      </div>
    )
  }
  if (state.isError) {
    return (
      <div className={cn(card, 'rounded-2xl px-4 py-2.5')}>
        <ReadError message={state.error.message} retry={() => void state.refetch()} t={t} />
      </div>
    )
  }
  const enabled = state.data.enabled
  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          card,
          'flex flex-wrap items-center gap-3 self-start rounded-full py-1.5 pr-2 pl-4',
        )}
      >
        <span role="status" className="flex items-center gap-2 text-sm font-medium">
          <span
            aria-hidden="true"
            className={cn('h-2 w-2 rounded-full', enabled ? 'bg-warning' : 'bg-fg-faint')}
          />
          {t.demoData} · {change.isPending ? t.saving : enabled ? t.demoDataOn : t.demoDataOff}
        </span>
        <ToggleSwitch
          compact
          checked={enabled}
          disabled={change.isPending}
          label={t.demoDataToggleLabel}
          onToggle={() => change.mutate({ enabled: !enabled })}
        />
      </div>
      {change.isError && (
        <p role="alert" className="rounded-lg bg-danger-bg px-3 py-1.5 text-sm text-danger-ink">
          {change.error.message}
        </p>
      )}
    </div>
  )
}

/** Full feature toggle panel for the admin catalog & settings screen. */
export function DemoDataPanel({ t }: { t: AdminCopy }) {
  const { state, change } = useDemoDataMode()
  return (
    <section className={cn(card, 'flex flex-wrap items-center gap-5 p-6')}>
      <div className="flex min-w-0 flex-[1_1_22rem] flex-col gap-1.5">
        <h2 className={eyebrow}>{t.demoData}</h2>
        <p className="font-display text-2xl leading-tight font-medium">{t.demoDataTitle}</p>
        <p className="text-sm text-fg-muted">{t.demoDataEffect}</p>
      </div>
      {state.isPending && (
        <p role="status" className="text-fg-muted">
          {t.loading}
        </p>
      )}
      {state.isError && (
        <ReadError message={state.error.message} t={t} retry={() => void state.refetch()} />
      )}
      {state.isSuccess && (
        <div className="flex flex-wrap items-center gap-3">
          <span
            role="status"
            className={cn(
              'flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium',
              state.data.enabled ? 'bg-warning-bg text-warning' : 'bg-muted text-fg-2',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-2 w-2 rounded-full',
                state.data.enabled ? 'bg-warning' : 'bg-fg-faint',
              )}
            />
            {change.isPending ? t.saving : state.data.enabled ? t.demoDataOn : t.demoDataOff}
          </span>
          <ToggleSwitch
            checked={state.data.enabled}
            disabled={change.isPending}
            label={t.demoDataToggleLabel}
            onToggle={() => change.mutate({ enabled: !state.data.enabled })}
          />
        </div>
      )}
      {change.isError && (
        <p role="alert" className="w-full rounded-lg bg-danger-bg px-3 py-2 text-danger-ink">
          {change.error.message}
        </p>
      )}
    </section>
  )
}
