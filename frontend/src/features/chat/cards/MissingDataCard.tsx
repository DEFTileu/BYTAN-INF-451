import { cn } from '@/lib/cn'
import type { Card } from '@/api/types'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'missing_data' }>['data']

export function MissingDataCard({ data }: { data: Data } & CardActions) {
  return (
    <div className={cn(cardSurface, 'flex flex-col gap-3 p-5')}>
      <b>I can't see your {data.what} yet</b>
      <span className="text-fg-muted">
        Eligibility needs your passed courses. Connect SDU and I'll check right away. I won't guess.
      </span>
      <a
        href="/api/auth/sdu/start"
        className="press inline-flex h-10 items-center self-start rounded-[10px] bg-ink px-4 text-sm font-medium text-ink-fg hover:opacity-90"
      >
        Connect SDU Platform
      </a>
    </div>
  )
}
