import { Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { toneOf, toneVars } from '@/lib/tone'
import type { Card } from '@/api/types'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'plan' }>['data']

export function PlanCard({ data, plan, limit }: { data: Data } & CardActions) {
  const over = data.credits > data.credit_limit
  return (
    <div className={cardSurface}>
      {data.courses.map((c) => (
        <div
          key={c.code}
          className="flex items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-sm"
            style={{ background: toneVars(toneOf(c.code, plan)).stripe }}
          />
          <b className="w-16 shrink-0 font-semibold">{c.code}</b>
          <span className="min-w-0 flex-1 truncate">{c.title}</span>
          {c.retake && <Tag>Retake</Tag>}
          {c.kind === 'elective' && <Tag>Elective</Tag>}
          <span className="w-10 shrink-0 text-right font-mono text-xs text-fg-muted">
            {c.credits} cr
          </span>
        </div>
      ))}
      <div className="flex justify-between px-4 py-3 text-sm">
        <span className="text-fg-muted">Total</span>
        <span className={cn('font-semibold', over ? 'text-danger' : 'text-fg')}>
          {data.credits} / {limit || data.credit_limit} credits
        </span>
      </div>
    </div>
  )
}
