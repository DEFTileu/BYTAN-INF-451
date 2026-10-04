import { CircleHelp, Lock, LockOpen } from 'lucide-react'

import { Badge } from '@/components/ui/Badge'

/**
 * Eligible or locked: icon + text + colour, never colour alone (WCAG 1.4.1). The verdict comes
 * from the backend.
 */
export function EligibilityBadge({
  eligible,
  complete = true,
}: {
  eligible: boolean
  complete?: boolean
}) {
  if (!complete) {
    return (
      <Badge tone="warning" icon={<CircleHelp className="size-3" aria-hidden="true" />}>
        Needs data
      </Badge>
    )
  }

  return eligible ? (
    <Badge tone="success" icon={<LockOpen className="size-3" aria-hidden="true" />}>
      Eligible
    </Badge>
  ) : (
    <Badge tone="danger" icon={<Lock className="size-3" aria-hidden="true" />}>
      Locked
    </Badge>
  )
}
