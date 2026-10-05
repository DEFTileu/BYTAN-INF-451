import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'

export function RequestError({
  title,
  error,
  onRetry,
}: {
  title: string
  error: Error
  onRetry: () => void
}) {
  return (
    <Alert
      tone="warning"
      title={title}
      action={
        !(error instanceof ApiError) || error.retryable ? (
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : undefined
      }
    >
      {error instanceof ApiError ? error.message : 'The request did not complete. Try again.'}
    </Alert>
  )
}
