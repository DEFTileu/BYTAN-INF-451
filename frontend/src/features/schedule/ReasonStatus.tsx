import { Check, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { variantCopy } from '@/features/schedule/variantCopy'

/** Met or missed as icon plus word, so the outcome never rests on colour. */
export function ReasonStatus({
  satisfied,
  neutral = false,
  language,
}: {
  satisfied: boolean
  neutral?: boolean
  language?: string
}) {
  const copy = variantCopy(language)
  const Icon = satisfied ? Check : X
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium',
        neutral
          ? 'text-[var(--color-fg-muted)]'
          : satisfied
            ? 'text-[var(--color-success)]'
            : 'text-[var(--color-warning)]',
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {satisfied ? copy.met : copy.missed}
    </span>
  )
}
