import { Button } from '@/components/ui/primitives'
import type { Card } from '@/api/types'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'recommend' }>['data']

export function RecommendCard({ data, plan, onSend }: { data: Data } & CardActions) {
  const top = data.items[0]
  const over =
    top !== undefined && data.credits_after != null && data.credits_after > data.credit_limit
  return (
    <div className="flex flex-col gap-3">
      <ol className={cardSurface}>
        {data.items.map((r, i) => (
          <li
            key={r.code}
            className="flex items-start gap-3 border-b border-line-2 px-4 py-3 last:border-b-0"
          >
            <span className="w-4 shrink-0 pt-0.5 font-mono text-xs text-fg-subtle">{i + 1}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span>
                <b>{r.code}</b> {r.title} · {r.credits} cr
              </span>
              {r.reasons.length > 0 && (
                <span className="text-[13px] text-fg-muted">{r.reasons.join('. ')}</span>
              )}
            </div>
            {plan.includes(r.code) ? (
              <span className="shrink-0 text-xs text-fg-muted">In your plan</span>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onSend(`Add ${r.code} to my plan`)}
              >
                Add
              </Button>
            )}
          </li>
        ))}
      </ol>
      {over && top && (
        <p className="rounded-xl bg-warning-bg px-4 py-3 text-[13px] text-warning">
          Adding {top.code} puts you at {data.credits_after} of {data.credit_limit} credits. Drop a
          course first, or ask your advisor about an overload
        </p>
      )}
    </div>
  )
}
