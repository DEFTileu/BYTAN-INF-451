import { Lock, LockOpen } from 'lucide-react'

import { Badge } from '@/components/ui/Badge'

/**
 * Eligible or locked.
 *
 * Icon + text + colour, never colour alone (WCAG 1.4.1 and docs/design-system.md). The verdict
 * itself always comes from the backend — the UI does not decide eligibility.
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
