import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { LoginForm } from '@/features/auth/LoginForm'
import { SduSignInForm } from '@/features/auth/SduSignInForm'
import { useSignInMethods } from '@/features/auth/useSignInMethods'
import { cn } from '@/lib/cn'
import { NEXT_PARAM, REASON_PARAM, SDU_SESSION_EXPIRED_REASON } from '@/routes/paths'

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const arrivedViaRedirect = Boolean(searchParams.get(NEXT_PARAM))
  const sessionExpired = searchParams.get(REASON_PARAM) === SDU_SESSION_EXPIRED_REASON

  const methods = useSignInMethods()
  const sduUnavailable = methods.data?.sdu.available === false
  const [emailToggled, setEmailToggled] = useState<boolean>()
  const emailOpen = emailToggled ?? sduUnavailable

  return (
    <AuthLayout
      title="Log in to BYTAN"
      panelHeadline="Pick up right where you left off."
      subtitle={
        <>
          <p>Use your SDU portal account to see your courses, eligibility and timetable.</p>
          {arrivedViaRedirect ? <p>You need to log in to see this.</p> : null}
        </>
      }
      footer="BYTAN never submits a registration to the SDU portal."
    >
      {sessionExpired ? (
        <Alert tone="warning" title="Your SDU session expired, sign in again." />
      ) : null}

      {methods.isLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="Checking sign-in options">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : (
        <SduSignInForm disabled={sduUnavailable} onUseEmail={() => setEmailToggled(true)} />
      )}

      <section
        className={cn(
          'space-y-5 border-t border-[var(--color-border)] pt-5',
          sduUnavailable && 'border-t-0 pt-0',
        )}
      >
        {sduUnavailable ? (
          <h2 className="text-base font-medium text-[var(--color-fg)]">
            Sign in with e-mail (demo)
          </h2>
        ) : (
          <button
            type="button"
            aria-expanded={emailOpen}
            aria-controls="email-signin"
            onClick={() => setEmailToggled(!emailOpen)}
            className="flex w-full items-center justify-between rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]"
          >
            Sign in with e-mail (demo)
            <ChevronDown
              className={cn('size-4 transition-transform duration-200', emailOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
        )}
        {emailOpen ? (
          <div id="email-signin">
            <LoginForm />
          </div>
        ) : null}
      </section>
    </AuthLayout>
  )
}
