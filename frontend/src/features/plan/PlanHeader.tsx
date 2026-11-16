import { useId } from 'react'

import type { TermList } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { creditsOver, lastStepText, minutesAgo, termLabel } from './format'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'

const SELECT =
  'h-10 min-w-0 max-w-full cursor-pointer rounded-[10px] border border-line-strong bg-surface px-3 text-[15px] font-medium text-fg outline-none focus:border-accent max-sm:h-11'

export function PlanHeader({ terms }: { terms: TermList | null }) {
  const { t, view, actions, now } = usePlan()
  const selectId = useId()
  const preview = view.term.mode === 'preview'
  const list = terms?.terms.some((x) => x.term_id === view.term.term_id)
    ? terms.terms
    : [view.term, ...(terms?.terms ?? [])]

  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={selectId} className="sr-only">
          {t.term.select}
        </label>
        <select
          id={selectId}
          value={view.term.term_id}
          onChange={(e) => actions.onSelectTerm(e.target.value)}
          className={SELECT}
        >
          {list.map((term) => (
            <option key={term.term_id} value={term.term_id}>
              {termLabel(term, t)}
            </option>
          ))}
        </select>
        {preview ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusLine icon="wait" tone="muted">
              {t.term.preview}
            </StatusLine>
            <Button
              size="sm"
              className={TOUCH}
              onClick={() => actions.onSelectTerm(view.term.term_id)}
            >
              {t.term.check}
            </Button>
          </span>
        ) : (
          <StatusLine icon="check" tone="success">
            {t.term.live}
          </StatusLine>
        )}
        {view.term.source === 'demo' && <Tag>{t.term.demo}</Tag>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <CreditsMeter />
        {!preview && (
          <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[13px] text-fg-muted">
            {view.seats_checked_at
              ? t.seats.fresh(minutesAgo(view.seats_checked_at, now))
              : t.seats.stale}
            <span aria-hidden="true">·</span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t.seats.refreshLabel}
              className={TOUCH}
              onClick={actions.onRefreshSeats}
            >
              <Icon name="retry" size={14} />
              {t.seats.refresh}
            </Button>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[13px] text-fg-muted">
        <Button
          variant="ghost"
          size="sm"
          disabled={!view.can_undo}
          className={TOUCH}
          onClick={actions.onUndo}
        >
          <Icon name="back" size={14} />
          {t.undo.button}
        </Button>
        <span>
          {!view.can_undo ? t.undo.none : view.last_step ? lastStepText(view.last_step, t) : null}
        </span>
      </div>
    </header>
  )
}

function CreditsMeter() {
  const { t, view } = usePlan()
  const over = creditsOver(view)
  const max = Math.max(view.credit_limit, view.credits, 1)
  return (
    <div className="flex min-w-[200px] flex-1 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[15px] font-semibold">
          {t.credits.value(view.credits, view.credit_limit)}
        </span>
        {over > 0 && (
          <StatusLine icon="alert" tone="warning" className="font-medium">
            {t.credits.over(over)}
          </StatusLine>
        )}
      </div>
      <div
        role="meter"
        aria-label={t.credits.label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={view.credits}
        aria-valuetext={t.credits.value(view.credits, view.credit_limit)}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn('h-full rounded-full', over > 0 ? 'bg-warning' : 'bg-accent')}
          style={{ width: `${Math.min(100, (view.credits / max) * 100)}%` }}
        />
      </div>
    </div>
  )
}
