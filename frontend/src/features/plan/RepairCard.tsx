import { useId } from 'react'

import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'

import { repairChanges } from './format'
import { usePlan } from './PlanContext'
import { TONE_BOX, TOUCH } from './tone'

/** A replacement BYTAN proposes after a seat refresh. Nothing changes until the student says so. */
export function RepairCard() {
  const { t, view, actions } = usePlan()
  const titleId = useId()
  const repair = view.repair
  if (!repair) return null
  const changes = repairChanges(repair)

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2.5 rounded-xl border border-warning/30 bg-warning-bg/50 p-3.5"
    >
      <h3 id={titleId} className="m-0 flex items-center gap-2 text-sm font-semibold text-warning">
        <Icon name="alert" size={16} />
        {t.repair.title}
      </h3>
      <span className="text-[11px] font-semibold tracking-[0.04em] text-fg-faint uppercase">
        {t.repair.changes}
      </span>
      <ul
        aria-label={t.repair.changes}
        className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]"
      >
        {changes.map((c) => (
          <li key={c.from} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <code className="font-mono text-xs font-semibold">{c.from}</code>
            {c.kind && <span className="text-fg-muted">({t.kind[c.kind]})</span>}
            <Tag className={c.reason === null ? undefined : TONE_BOX.danger}>
              {c.reason === 'full'
                ? t.repair.full
                : c.reason === 'gone'
                  ? t.repair.gone
                  : t.repair.alongside}
            </Tag>
            {c.to.length > 0 ? (
              <>
                <Icon name="arrow" size={14} />
                <code className="font-mono text-xs font-semibold">{c.to.join(' + ')}</code>
              </>
            ) : (
              <span className="text-fg-muted">· {t.repair.removedOnly}</span>
            )}
          </li>
        ))}
      </ul>
      {repair.unresolved.length > 0 && (
        <p className="m-0 text-[13px] font-medium text-warning">
          {t.repair.unresolved(repair.unresolved.join(', '))}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          className={TOUCH}
          onClick={() => actions.onApplyRepair(repair.id)}
        >
          {t.repair.apply}
        </Button>
        <Button
          size="sm"
          className={TOUCH}
          onClick={() => actions.onOp({ op: 'dismiss_repair', proposal_id: repair.id })}
        >
          {t.repair.dismiss}
        </Button>
        <button
          type="button"
          onClick={actions.onShowAlternatives}
          className="ml-auto cursor-pointer text-xs font-medium text-accent-ink hover:underline max-sm:min-h-11"
        >
          {t.repair.others}
        </button>
      </div>
      <p className="m-0 text-xs text-fg-muted">{t.repair.dismissNote}</p>
    </section>
  )
}
