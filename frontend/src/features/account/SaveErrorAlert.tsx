import type { Ref } from 'react'

import type { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'

/** The backend refuses name and studies edits on an SDU account; its own wording is not shown. */
const SDU_READ_ONLY_MESSAGE =
  'Your name and studies come from SDU Platform and cannot be changed in BYTAN.'

/**
 * A save the server did not attribute to a field: an `Alert` at the top of the section, focusable
 * so the section can move focus to it (`LoginForm`'s `alertRef` idiom — focus was on `Save`, not
 * mid-field, so moving it is safe). `Try again` only when retrying could help.
 */
export function SaveErrorAlert({
  alertRef,
  title,
  error,
  onRetry,
}: {
  alertRef: Ref<HTMLDivElement>
  title: string
  error: ApiError
  onRetry: () => void
}) {
  return (
    <div ref={alertRef} tabIndex={-1}>
      <Alert
        tone="danger"
        title={title}
        action={
          error.retryable ? (
            <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {error.code === 'sdu_profile_read_only'
          ? SDU_READ_ONLY_MESSAGE
          : error.message || 'Something went wrong. Try again.'}
      </Alert>
    </div>
  )
}
