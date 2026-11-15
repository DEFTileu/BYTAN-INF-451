import type { OpResult } from '@/api/types'

import { opResultText } from './format'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'

/** What the last operation refused, in words. Applied and unchanged ones need no notice: the plan shows them. */
export function OpNotices({ results }: { results: OpResult[] }) {
  const { t } = usePlan()
  const rejected = results.filter((r) => r.status === 'rejected')
  if (rejected.length === 0) return null
  return (
    <Notice tone="danger" alert>
      <b className="font-semibold">{t.ops.rejected}</b>
      <ul className="m-0 mt-1 list-none p-0">
        {rejected.map((r) => (
          <li key={`${r.op}-${r.ref}`}>
            <code className="font-mono">{r.ref}</code>: {opResultText(r, t)}
          </li>
        ))}
      </ul>
    </Notice>
  )
}
