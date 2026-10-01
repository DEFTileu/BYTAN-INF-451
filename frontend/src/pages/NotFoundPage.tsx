import { Link } from 'react-router-dom'

import { DEFAULT_AUTHENTICATED_PATH } from '@/routes/paths'

export function NotFoundPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl space-y-3 px-4 py-16">
      <h1 className="text-2xl font-semibold text-[var(--color-fg)]">Page not found</h1>
      <p className="text-[var(--color-fg-muted)]">
        That address does not exist.{' '}
        <Link to={DEFAULT_AUTHENTICATED_PATH} className="text-[var(--color-primary)] underline">
          Go to the assistant
        </Link>
        .
      </p>
    </main>
  )
}
