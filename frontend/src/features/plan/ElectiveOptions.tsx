import { useState } from 'react'

import type { ElectiveFacts } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { Disclosure } from './Disclosure'
import { signalText, reasonText } from './format'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TONE_BOX, TOUCH } from './tone'
import type { ElectiveOptionsState } from './types'

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)

/** A slot's ranked options, in place under its row, then the ones it cannot offer. */
export function ElectiveOptions({
  slot,
  state,
}: {
  slot: string
  state: ElectiveOptionsState | undefined
}) {
  const { t, actions } = usePlan()
  const [why, setWhy] = useState(false)

  if (!state || state.status === 'loading') {
    return (
      <p role="status" className="m-0 flex items-center gap-2 py-1 text-[13px] text-fg-muted">
        <Icon name="spin" size={14} />
        {t.slot.loading}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <Notice tone="danger" alert>
        <span className="flex flex-wrap items-center gap-2">
          {t.slot.error}
          <Button
            size="sm"
            className={TOUCH}
            onClick={() => actions.onRequestElectiveOptions?.(slot)}
          >
            {t.slot.retry}
          </Button>
        </span>
      </Notice>
    )
  }

  const { ranked, unavailable } = state.view
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-[0.04em] text-fg-faint uppercase">
          {t.slot.ranked}
        </span>
        {ranked.length > 0 && (
          <button
            type="button"
            aria-pressed={why}
            onClick={() => setWhy((w) => !w)}
            className="cursor-pointer text-xs font-medium text-accent-ink hover:underline max-sm:min-h-11"
          >
            {t.slot.reasonsLabel}
          </button>
        )}
      </div>
      {ranked.length === 0 ? (
        <p className="m-0 border-t border-line-2 py-2 text-[13px] text-fg-muted">
          {t.slot.noRanked}
        </p>
      ) : (
        <ul aria-label={t.slot.ranked} className="m-0 flex list-none flex-col p-0">
          {ranked.map((o) => (
            <RankedOption key={o.code} option={o} slot={slot} why={why} />
          ))}
        </ul>
      )}
      {unavailable.length > 0 && (
        <div className="border-t border-line-2 pt-1">
          <Disclosure title={t.slot.unavailable} count={`· ${unavailable.length}`}>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {unavailable.map((o) => (
                <li key={o.code} className="flex flex-col gap-0.5 rounded-lg bg-muted px-3 py-2">
                  <span className="truncate">
                    <code className="font-mono text-xs font-semibold">{o.code}</code> {o.title}
                  </span>
                  <StatusLine icon="lock" tone="danger" className="text-xs">
                    {reasonText(o, t)}
                  </StatusLine>
                </li>
              ))}
            </ul>
          </Disclosure>
        </div>
      )}
    </div>
  )
}

function FitTag({ option: o }: { option: ElectiveFacts }) {
  const { t } = usePlan()
  const [text, tone] = !o.has_sections
    ? ([t.slot.noSections, TONE_BOX.warning] as const)
    : o.fits
      ? o.fits_unchanged
        ? ([t.slot.fitsUnchanged, TONE_BOX.success] as const)
        : ([t.slot.fits, 'bg-accent/10 text-accent-ink'] as const)
      : ([t.slot.notFit, TONE_BOX.warning] as const)
  return <Tag className={cn('shrink-0 whitespace-nowrap', tone)}>{text}</Tag>
}

function RankedOption({
  option: o,
  slot,
  why,
}: {
  option: ElectiveFacts
  slot: string
  why: boolean
}) {
  const { t, actions } = usePlan()
  // The fit tag and the seat count already say what the other signals do; they show with their weights on request.
  const signals = why
    ? o.signals
    : o.signals.filter((s) => s.name === 'interest' || s.name === 'unlocks')
  const facts = [
    ...signals.map((s) => `${signalText(s, t)}${why ? ` ${signed(s.weight)}` : ''}`),
    t.slot.seats(o.seats_left),
    o.language && t.slot.language(o.language),
  ].filter(Boolean)
  return (
    <li className="flex items-center gap-2.5 border-t border-line-2 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <span>
          <code className="font-mono text-xs font-semibold">{o.code}</code> {o.title}
        </span>
        <span className="text-xs text-fg-muted">{facts.join(' · ')}</span>
        {o.eligible === null && (
          <StatusLine icon="alert" tone="warning" className="text-xs">
            {t.slot.prereqUnknown}
          </StatusLine>
        )}
        {o.provisional_for.length > 0 && (
          <StatusLine icon="wait" tone="warning" className="text-xs">
            {t.status.provisional} {o.provisional_for.join(', ')}
          </StatusLine>
        )}
      </div>
      <FitTag option={o} />
      <Button
        size="sm"
        className={TOUCH}
        aria-label={t.slot.pickLabel(o.code, slot)}
        onClick={() => actions.onOp({ op: 'choose_elective', slot, code: o.code })}
      >
        {t.slot.pick}
      </Button>
    </li>
  )
}
