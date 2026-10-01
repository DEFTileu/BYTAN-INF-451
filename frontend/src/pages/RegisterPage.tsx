import { ArrowRight } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { Skeleton } from '@/components/ui/Skeleton'
import { RegisterForm } from '@/features/auth/RegisterForm'
import { useRedirectWhenAuthenticated } from '@/features/auth/useRedirectWhenAuthenticated'
import { useSignInMethods } from '@/features/auth/useSignInMethods'
import { LOGIN_PATH } from '@/routes/paths'

function RedirectWhenAuthenticated() {
  useRedirectWhenAuthenticated()
  return null
}

export function RegisterPage() {
  const methods = useSignInMethods()

  if (!methods.isLoading && methods.data?.email_registration?.available !== true) {
    return <Navigate to={LOGIN_PATH} replace />
  }

  return (
    <AuthLayout
      title="Create your BYTAN account"
      panelHeadline="Your semester, checked before you commit."
      subtitle="Register with your SDU e-mail to see your courses, eligibility and timetable."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to={LOGIN_PATH}
            className="group inline-flex items-center gap-1 font-medium text-[var(--color-primary)] underline underline-offset-4"
          >
            Log in
            <ArrowRight
              className="size-3.5 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </>
      }
    >
      {methods.isLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="Checking sign-in options">
          <RedirectWhenAuthenticated />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : (
        <RegisterForm />
      )}
    </AuthLayout>
  )
}
