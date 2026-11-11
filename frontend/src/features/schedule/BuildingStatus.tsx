import { Loader2 } from 'lucide-react'
import { variantCopy } from '@/features/schedule/variantCopy'

/** One status row for when something is already on screen and a new request is running. */
export function BuildingStatus({ language = 'en' }: { language?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-[var(--color-fg-muted)]">
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
      {variantCopy(language).buildingTitle}
    </p>
  )
}
