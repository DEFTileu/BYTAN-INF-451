import { Info } from 'lucide-react'

import { Badge } from '@/components/ui/Badge'
import { guidedCopy } from '@/features/assistant/guidedCopy'

/** Marks a reply the engines did not verify, so it is not read as a verdict. Informational, not an error. */
export function AssistantNotChecked({ language }: { language: string }) {
  const copy = guidedCopy(language)
  return (
    <div role="note" aria-label={copy.notCheckedLabel}>
      <Badge tone="info" icon={<Info className="size-3.5 shrink-0" aria-hidden="true" />}>
        {copy.notChecked}
      </Badge>
    </div>
  )
}
