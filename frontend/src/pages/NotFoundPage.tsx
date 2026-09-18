import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold text-[var(--color-fg)]">Page not found</h1>
      <p className="text-[var(--color-fg-muted)]">
        That address does not exist.{' '}
        <Link to="/courses" className="text-[var(--color-primary)] underline">
          Go to the course catalog
        </Link>
        .
      </p>
    </div>
  )
}
