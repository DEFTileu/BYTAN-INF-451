import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import type { Strings } from './strings'

const BAR = 'anim-shimmer rounded-lg'

/** Loading: the header, three course rows and a grid block, so nothing jumps when the plan arrives. */
export function PlanSkeleton({ t }: { t: Strings }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t.states.loadingLabel}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-3">
        <div className={`${BAR} h-10 w-56`} />
        <div className={`${BAR} h-5 w-72 max-w-full`} />
        <div className={`${BAR} h-3 w-full`} />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className={`${BAR} h-[76px] w-full`} />
      ))}
      <div className={`${BAR} h-48 w-full`} />
    </div>
  )
}

export function PlanEmpty({ t }: { t: Strings }) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line-strong p-6 text-center">
      <Icon name="doc" size={24} className="text-fg-faint" />
      <b className="font-semibold">{t.empty.title}</b>
      <span className="max-w-[280px] text-[13px] text-fg-muted">{t.empty.body}</span>
    </div>
  )
}

export function PlanError({ t, onRetry }: { t: Strings; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-danger-line bg-danger-bg p-6 text-center text-danger-ink"
    >
      <Icon name="alert" size={24} />
      <b className="font-semibold">{t.states.errorTitle}</b>
      <span className="max-w-[280px] text-[13px]">{t.states.errorBody}</span>
      {onRetry && (
        <Button variant="danger" className="mt-1 max-sm:min-h-11" onClick={onRetry}>
          <Icon name="retry" size={14} />
          {t.states.retry}
        </Button>
      )}
    </div>
  )
}
