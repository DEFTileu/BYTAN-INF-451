import { useEffect, type RefObject } from 'react'

import type { ApiError } from '@/api/client'
import { firstFieldWithError, saveErrorsByField } from '@/features/account/saveError'

/**
 * After a failed save, move focus to where the failure is shown — the first field it landed on,
 * otherwise the section's alert — so focus never leaves the section the student was working in
 * (docs/design/account-settings.md, *Accessibility notes*).
 *
 * An effect because the target only exists, and is only enabled again, once the render that
 * carries the error has committed. `fields` is in the section's visual order.
 */
export function useSaveErrorFocus<Field extends string>(
  error: ApiError | null,
  fields: readonly Field[],
  fieldRefs: Record<Field, RefObject<HTMLInputElement | null>>,
  alertRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (!error) return
    const field = firstFieldWithError(saveErrorsByField(error, fields), fields)
    if (field) {
      fieldRefs[field].current?.focus()
    } else {
      alertRef.current?.focus()
    }
    // `fields`/`fieldRefs` are fresh each render but stable in content; only a new error refocuses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error])
}
