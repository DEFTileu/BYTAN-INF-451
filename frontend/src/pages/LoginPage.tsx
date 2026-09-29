import { ArrowRight } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { LoginForm } from '@/features/auth/LoginForm'
import { NEXT_PARAM, REGISTER_PATH } from '@/routes/paths'

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const arrivedViaRedirect = Boolean(searchParams.get(NEXT_PARAM))

  return (
    <AuthLayout
      title="Log in to BYTAN"
      panelHeadline="Pick up right where you left off."
      subtitle={
        <>
          <p>Use your BYTAN account to see your courses, eligibility and timetable.</p>
          {arrivedViaRedirect ? <p>You need to log in to see this.</p> : null}
        </>
      }
      footer={
        <>
          New to BYTAN?{' '}
          <Link
            to={REGISTER_PATH}
            className="group inline-flex items-center gap-1 font-medium text-[var(--color-primary)] underline underline-offset-4"
          >
            Create an account
            <ArrowRight
              className="size-3.5 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthLayout>
  )
}
