import { Lock, LockOpen } from 'lucide-react'

import { Badge } from '@/components/ui/Badge'

/**
 * Eligible or locked: icon + text + colour, never colour alone (WCAG 1.4.1). The verdict comes
 * from the backend.
 */
export function EligibilityBadge({ eligible }: { eligible: boolean }) {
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
