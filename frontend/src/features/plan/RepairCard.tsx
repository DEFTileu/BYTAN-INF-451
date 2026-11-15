import { useId } from 'react'

import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import { repairChanges } from './format'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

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
      className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-warning bg-warning-bg p-4 text-warning"
    >
      <h4 id={titleId} className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <Icon name="alert" size={16} />
        {t.repair.title}
      </h4>
      <ul
        aria-label={t.repair.changes}
        className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px] text-fg"
      >
        {changes.map((c) => (
          <li key={c.from} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <code className="font-mono font-semibold">{c.from}</code>
            {c.kind && <span className="text-fg-muted">({t.kind[c.kind]})</span>}
            <span className="text-fg-muted">
              {c.reason === 'full'
                ? t.repair.full
                : c.reason === 'gone'
                  ? t.repair.gone
                  : t.repair.alongside}
            </span>
            {c.to.length > 0 ? (
              <>
                <Icon name="arrow" size={14} />
                <code className="font-mono font-semibold">{c.to.join(' + ')}</code>
              </>
            ) : (
              <span className="text-fg-muted">· {t.repair.removedOnly}</span>
            )}
          </li>
        ))}
      </ul>
      {repair.unresolved.length > 0 && (
        <p className="m-0 text-[13px] font-medium">
          {t.repair.unresolved(repair.unresolved.join(', '))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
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
        <Button variant="ghost" size="sm" className={TOUCH} onClick={actions.onShowAlternatives}>
          {t.repair.others}
        </Button>
      </div>
      <p className="m-0 text-[12px] text-fg-muted">{t.repair.dismissNote}</p>
    </section>
  )
}
