import { useEffect, type ReactNode } from 'react'

import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import { Notice } from './Notice'
import { TOUCH } from './tone'
import type { Lookup } from './types'

/** What a lookup by course code shows while it loads and when it fails; it asks for the code once if nobody has. */
export function LookupView<T>({
  state,
  code,
  request,
  labels,
  children,
}: {
  state: Lookup<T> | undefined
  code: string
  request: ((code: string) => void) | undefined
  labels: { loading: string; error: string; retry: string }
  children: (data: T) => ReactNode
}) {
  const unasked = state === undefined
  useEffect(() => {
    if (unasked) request?.(code)
  }, [unasked, request, code])

  if (state?.status === 'ready') return children(state.data)
  if (state?.status === 'error') {
    return (
      <Notice tone="danger" alert>
        <span className="flex flex-wrap items-center gap-2">
          {labels.error}
          <Button size="sm" className={TOUCH} onClick={() => request?.(code)}>
            {labels.retry}
          </Button>
        </span>
      </Notice>
    )
  }
  return (
    <p role="status" className="m-0 flex items-center gap-2 text-[13px] text-fg-muted">
      <Icon name="spin" size={14} />
      {labels.loading}
    </p>
  )
}
