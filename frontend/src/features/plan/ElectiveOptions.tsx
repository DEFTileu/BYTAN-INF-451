import type { ElectiveFacts } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'

import { signalText, reasonText } from './format'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'
import type { ElectiveOptionsState } from './types'

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`)

/** A slot's ranked options with the signals behind each rank, then the ones it cannot offer. */
export function ElectiveOptions({
  slot,
  state,
}: {
  slot: string
  state: ElectiveOptionsState | undefined
}) {
  const { t, actions } = usePlan()

  if (!state || state.status === 'loading') {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-[13px] text-fg-muted">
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
    <div className="flex flex-col gap-3">
      {ranked.length === 0 ? (
        <p className="m-0 text-[13px] text-fg-muted">{t.slot.noRanked}</p>
      ) : (
        <ul aria-label={t.slot.ranked} className="m-0 flex list-none flex-col gap-2 p-0">
          {ranked.map((o) => (
            <RankedOption key={o.code} option={o} slot={slot} />
          ))}
        </ul>
      )}
      {unavailable.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="m-0 text-[13px] font-semibold text-fg-2">{t.slot.unavailable}</h4>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {unavailable.map((o) => (
              <li key={o.code} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <code className="font-mono text-[13px] font-semibold">{o.code}</code>
                  <span>{o.title}</span>
                </span>
                <StatusLine icon="lock" tone="danger">
                  {reasonText(o, t)}
                </StatusLine>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function RankedOption({ option: o, slot }: { option: ElectiveFacts; slot: string }) {
  const { t, actions } = usePlan()
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-surface-2 p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <code className="font-mono text-[13px] font-semibold">{o.code}</code>
          <span className="font-medium">{o.title}</span>
        </span>
        <span className="shrink-0 text-[13px] text-fg-muted">{t.course.credits(o.credits)}</span>
      </div>

      {o.signals.length > 0 && (
        <ul aria-label={t.slot.reasonsLabel} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {o.signals.map((s) => (
            <li key={`${s.name}-${s.params.tag ?? s.params.course ?? ''}`}>
              <Tag>
                {signalText(s, t)} {signed(s.weight)}
              </Tag>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {!o.has_sections ? (
          <StatusLine icon="alert" tone="warning">
            {t.slot.noSections}
          </StatusLine>
        ) : o.fits ? (
          <StatusLine icon="check" tone="success">
            {t.slot.fits}
            {o.fits_unchanged ? ` · ${t.slot.fitsUnchanged}` : ''}
          </StatusLine>
        ) : (
          <StatusLine icon="alert" tone="warning">
            {t.slot.notFit}
          </StatusLine>
        )}
        {o.eligible === null && (
          <StatusLine icon="alert" tone="warning">
            {t.slot.prereqUnknown}
          </StatusLine>
        )}
        {o.provisional_for.length > 0 && (
          <StatusLine icon="wait" tone="warning">
            {t.status.provisional} {o.provisional_for.join(', ')}
          </StatusLine>
        )}
        <span className="text-[13px] text-fg-muted">{t.slot.seats(o.seats_left)}</span>
        {o.language && (
          <span className="text-[13px] text-fg-muted">{t.slot.language(o.language)}</span>
        )}
      </div>

      <div>
        <Button
          variant="primary"
          size="sm"
          className={TOUCH}
          aria-label={t.slot.pickLabel(o.code, slot)}
          onClick={() => actions.onOp({ op: 'choose_elective', slot, code: o.code })}
        >
          {t.slot.pick}
        </Button>
      </div>
    </li>
  )
}
