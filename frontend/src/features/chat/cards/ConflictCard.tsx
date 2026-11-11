import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { WEEKDAY_LABEL } from '@/lib/periods'
import type { Card } from '@/api/types'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'conflict' }>['data']

export function ConflictCard({ data, onSend }: { data: Data } & CardActions) {
  const { suggestion } = data
  return (
    <div className="flex flex-col gap-3">
      <div className={cn(cardSurface, 'border-danger-line')}>
        {data.conflicts.map((c) => (
          <div key={`${c.a}-${c.b}`} className="border-b border-danger-line last:border-b-0">
            <div className="flex flex-col gap-1 bg-danger-bg px-5 py-4">
              <b className="text-danger-ink">
                {WEEKDAY_LABEL[c.weekday] ?? c.weekday} {c.start}–{c.end} is taken twice
              </b>
            </div>
            <div className="grid grid-cols-2">
              <div className="border-r border-line-2 px-5 py-4">
                <code className="font-mono">{c.a}</code>
              </div>
              <div className="px-5 py-4">
                <code className="font-mono">{c.b}</code>
              </div>
            </div>
          </div>
        ))}
      </div>
      {suggestion && (
        <>
          <p>
            {suggestion.label} has {suggestion.seats_left} seats and fits.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => onSend(`Use ${suggestion.label}`)}>
              Use {suggestion.label}
            </Button>
            <Button variant="secondary" onClick={() => onSend('Keep my plan')}>
              Keep my plan
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
