import { cn } from '@/lib/cn'

/** Desktop header: title and subtitle on the left, the credit meter on the right. */
export function ConversationHeader({
  title,
  subtitle,
  credits,
  limit,
}: {
  title: string
  subtitle: string
  credits: number
  limit: number
}) {
  const over = limit > 0 && credits > limit
  const ratio = limit > 0 ? Math.min(1, credits / limit) : 0
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line-2 px-8 py-4">
      <div className="flex min-w-0 flex-col">
        <h1 className="truncate font-display text-[17px] leading-snug font-medium sm:text-xl">
          {title}
        </h1>
        <span className="text-[13px] text-fg-muted">{subtitle}</span>
      </div>
      <div className="flex min-w-40 flex-col gap-1">
        <div className="flex justify-between text-xs text-fg-muted">
          <span>Credits</span>
          <span className={cn('font-semibold', over ? 'text-danger' : 'text-fg')}>
            {credits} / {limit}
          </span>
        </div>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line-2">
          <div
            className={cn('h-full origin-left rounded-full', over ? 'bg-danger' : 'bg-ink')}
            style={{ transform: `scaleX(${ratio})`, transition: 'transform 400ms var(--ease-out)' }}
          />
        </div>
      </div>
    </header>
  )
}
