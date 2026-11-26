import { useId } from 'react'

import type { Relaxation, Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { relaxOp } from './format'
import { usePlan } from './PlanContext'
import { TONE_BOX, TOUCH } from './tone'
import type { Strings } from './strings'

function relaxText(r: Relaxation, t: Strings): { label: string; cost: string } {
  const day = t.days.acc[r.ref as Weekday] ?? r.ref
  switch (r.kind) {
    case 'free_day':
      return {
        label: t.diagnostics.relax.free_day(day),
        cost: t.diagnostics.cost.free_day(r.cost, day),
      }
    case 'earliest_start':
      return {
        label: t.diagnostics.relax.earliest_start(r.ref),
        cost: t.diagnostics.cost.earliest_start(r.cost),
      }
    case 'latest_end':
      return {
        label: t.diagnostics.relax.latest_end(r.ref),
        cost: t.diagnostics.cost.latest_end(r.cost),
      }
    case 'day_window':
      return {
        label: t.diagnostics.relax.day_window(day),
        cost: t.diagnostics.cost.day_window(r.cost, day),
      }
    case 'avoid_instructor':
      return { label: t.diagnostics.relax.avoid_instructor(r.ref), cost: '' }
    case 'pin':
      return { label: t.diagnostics.relax.pin(r.ref), cost: t.diagnostics.cost.pin(r.cost) }
  }
}

/** Why the timetable could not be built in full, and the concessions that would fix it. */
export function DiagnosticsCard() {
  const { t, view, actions } = usePlan()
  const titleId = useId()
  const d = view.diagnostics
  if (
    !d ||
    (d.relaxations.length === 0 && d.drops.length === 0 && d.incompatible_pairs.length === 0)
  ) {
    return null
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2.5 rounded-xl border border-danger-line bg-danger-bg/40 p-3.5"
    >
      <h4
        id={titleId}
        className="m-0 flex items-center gap-2 text-sm font-semibold text-danger-ink"
      >
        <Icon name="alert" size={16} />
        {t.diagnostics.title}
      </h4>

      {d.incompatible_pairs.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{t.diagnostics.pairs}</span>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {d.incompatible_pairs.map(([a, b]) => (
              <li key={`${a}-${b}`}>
                <Tag className={cn('font-mono', TONE_BOX.danger)}>
                  {a} × {b}
                </Tag>
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.relaxations.length > 0 && (
        <div className="flex flex-col">
          <h5 className={LABEL}>{t.diagnostics.relaxTitle}</h5>
          <ul className="m-0 flex list-none flex-col p-0">
            {d.relaxations.map((r) => {
              const { label, cost } = relaxText(r, t)
              return (
                <ActionRow
                  key={`${r.kind}-${r.ref}`}
                  text={label}
                  hint={cost}
                  button={t.diagnostics.allow}
                  onClick={() => actions.onOp(relaxOp(view.preferences, r))}
                />
              )
            })}
          </ul>
        </div>
      )}

      {d.drops.length > 0 && (
        <div className="flex flex-col">
          <h5 className={LABEL}>{t.diagnostics.dropTitle}</h5>
          <ul className="m-0 flex list-none flex-col p-0">
            {d.drops.map(({ code, slot }) =>
              slot ? (
                <ActionRow
                  key={`${code}-${slot}`}
                  text={t.diagnostics.dropSlot(slot)}
                  button={t.slot.clear}
                  onClick={() => actions.onOp({ op: 'clear_elective', slot })}
                />
              ) : (
                <ActionRow
                  key={code}
                  text={t.diagnostics.drop(code)}
                  button={t.diagnostics.remove}
                  onClick={() => actions.onOp({ op: 'remove', code })}
                />
              ),
            )}
          </ul>
        </div>
      )}
    </section>
  )
}

const LABEL = 'm-0 text-[11px] font-semibold tracking-[0.04em] text-fg-faint uppercase'

function ActionRow({
  text,
  hint,
  button,
  onClick,
}: {
  text: string
  hint?: string
  button: string
  onClick: () => void
}) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <span className="flex min-w-0 flex-1 flex-col text-[13px]">
        {text}
        {hint && <span className="text-xs text-fg-muted">{hint}</span>}
      </span>
      <Button size="sm" className={TOUCH} aria-label={text} onClick={onClick}>
        {button}
      </Button>
    </li>
  )
}
