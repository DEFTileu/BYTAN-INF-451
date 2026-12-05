import { useId } from 'react'

import type { TermList } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton, Select, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { CREDIT_BAR_MAX, minutesAgo, stepSubjectsText, termLabel } from './format'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TONE_BOX, TOUCH } from './tone'

export function PlanHeader({ terms }: { terms: TermList | null }) {
  const { t, view, actions, now, compact } = usePlan()
  const selectId = useId()
  const preview = view.term.mode === 'preview'
  const undone = view.can_undo && view.last_step ? stepSubjectsText(view.last_step, view, t) : ''
  const list = terms?.terms.some((x) => x.term_id === view.term.term_id)
    ? terms.terms
    : [view.term, ...(terms?.terms ?? [])]

  return (
    <header
      className={cn(
        'flex shrink-0 flex-col gap-2.5 border-b border-line-2 bg-surface py-3.5',
        compact ? 'px-4' : 'px-5',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={selectId} className="sr-only">
          {t.term.select}
        </label>
        <Select
          id={selectId}
          className="[&_select]:h-8 [&_select]:rounded-lg [&_select]:text-[13px] max-sm:[&_select]:h-11"
          value={view.term.term_id}
          onChange={(e) => actions.onSelectTerm(e.target.value)}
        >
          {list.map((term) => (
            <option key={term.term_id} value={term.term_id}>
              {termLabel(term, t)}
            </option>
          ))}
        </Select>
        {preview ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusLine icon="wait" tone="warning" className="text-xs">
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
          <StatusLine icon="check" tone="success" className="text-xs">
            {view.final && !view.final.outdated ? t.term.checklist : t.term.live}
          </StatusLine>
        )}
        {view.term.source === 'demo' && (
          <Tag className={cn('ml-auto', TONE_BOX.warning)}>{t.term.demo}</Tag>
        )}
      </div>

      <CreditsMeter />

      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <Button
          size="sm"
          disabled={!view.can_undo}
          className={cn('min-w-0 max-w-[62%] shrink', TOUCH)}
          onClick={actions.onUndo}
        >
          <Icon name="back" size={14} />
          <span className="truncate">
            {view.can_undo ? t.undo.button : t.undo.none}
            {undone && (
              <>
                {' · '}
                <span className="font-normal">{undone}</span>
              </>
            )}
          </span>
        </Button>
        {!preview && (
          <>
            <span className="ml-auto whitespace-nowrap">
              {view.seats_checked_at
                ? t.seats.fresh(minutesAgo(view.seats_checked_at, now))
                : t.seats.stale}
            </span>
            <IconButton
              label={t.seats.refreshLabel}
              size={compact ? 44 : 36}
              className="-my-1.5 -mr-2"
              onClick={actions.onRefreshSeats}
            >
              <Icon name="retry" size={16} />
            </IconButton>
          </>
        )}
      </div>
    </header>
  )
}

function CreditsMeter() {
  const { t, view } = usePlan()
  const guide = t.credits.guide(view.credit_limit)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs text-fg-muted">
        <span>{t.credits.label}</span>
        <span>
          <b className="font-semibold text-fg">{view.credits}</b> / {CREDIT_BAR_MAX} · {guide}
        </span>
      </div>
      <div
        role="meter"
        aria-label={t.credits.label}
        aria-valuemin={0}
        aria-valuemax={CREDIT_BAR_MAX}
        aria-valuenow={Math.min(view.credits, CREDIT_BAR_MAX)}
        aria-valuetext={`${view.credits} / ${CREDIT_BAR_MAX} · ${guide}`}
        className="relative h-1.5 rounded-full bg-line-2"
      >
        <div
          className={cn(
            'h-full rounded-full',
            view.credits > CREDIT_BAR_MAX ? 'bg-warning' : 'bg-accent',
          )}
          style={{ width: `${Math.min(100, (view.credits / CREDIT_BAR_MAX) * 100)}%` }}
        />
        <span
          aria-hidden="true"
          className="absolute -top-[3px] h-3 w-0.5 rounded-sm bg-accent-soft"
          style={{ left: `${Math.min(100, (view.credit_limit / CREDIT_BAR_MAX) * 100)}%` }}
        />
      </div>
    </div>
  )
}
