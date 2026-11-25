import { useId } from 'react'

import type { Relaxation, Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import { relaxOp } from './format'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'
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
      className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
    >
      <h4 id={titleId} className="m-0 flex items-center gap-2 text-[15px] font-semibold">
        <Icon name="tune" size={16} />
        {t.diagnostics.title}
      </h4>

      {d.incompatible_pairs.length > 0 && (
        <div className="flex flex-col gap-1 text-[13px]">
          <span className="text-fg-muted">{t.diagnostics.pairs}</span>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {d.incompatible_pairs.map(([a, b]) => (
              <li key={`${a}-${b}`} className="rounded-md bg-muted px-2 py-0.5 font-mono">
                {a} + {b}
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.relaxations.length > 0 && (
        <div className="flex flex-col gap-2">
          <h5 className="m-0 text-[13px] font-semibold text-fg-2">{t.diagnostics.relaxTitle}</h5>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {d.relaxations.map((r) => {
              const { label, cost } = relaxText(r, t)
              return (
                <li key={`${r.kind}-${r.ref}`} className="flex flex-col items-start gap-1">
                  <Button
                    size="sm"
                    className={TOUCH}
                    onClick={() => actions.onOp(relaxOp(view.preferences, r))}
                  >
                    {label}
                  </Button>
                  {cost && <span className="text-[13px] text-fg-muted">{cost}</span>}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {d.drops.length > 0 && (
        <div className="flex flex-col gap-2">
          <h5 className="m-0 text-[13px] font-semibold text-fg-2">{t.diagnostics.dropTitle}</h5>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {d.drops.map(({ code, slot }) => (
              <li key={`${code}-${slot ?? ''}`}>
                {slot ? (
                  <Button
                    size="sm"
                    className={TOUCH}
                    onClick={() => actions.onOp({ op: 'clear_elective', slot })}
                  >
                    {t.diagnostics.dropSlot(slot)}
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    className={TOUCH}
                    onClick={() => actions.onOp({ op: 'remove', code })}
                  >
                    {t.diagnostics.drop(code)}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
