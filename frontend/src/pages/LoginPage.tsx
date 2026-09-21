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
      subtitle={
        <>
          <p>Use your BYTAN account to see your courses, eligibility and timetable.</p>
          {arrivedViaRedirect ? <p className="text-sm">You need to log in to see this.</p> : null}
        </>
      }
      footer={
        <>
          New to BYTAN?{' '}
          <Link to={REGISTER_PATH} className="text-[var(--color-primary)] underline">
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthLayout>
  )
}
