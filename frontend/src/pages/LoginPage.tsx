import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { describeLoginReason } from '@/features/auth/loginReason'
import { LoginForm } from '@/features/auth/LoginForm'
import { SduPlatformButton } from '@/features/auth/SduPlatformButton'
import { SduSignInForm } from '@/features/auth/SduSignInForm'
import { useRedirectWhenAuthenticated } from '@/features/auth/useRedirectWhenAuthenticated'
import { useSignInMethods } from '@/features/auth/useSignInMethods'
import { cn } from '@/lib/cn'
import { NEXT_PARAM, REASON_PARAM, REGISTER_PATH } from '@/routes/paths'

function RedirectWhenAuthenticated() {
  useRedirectWhenAuthenticated()
  return null
}

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const arrivedViaRedirect = Boolean(searchParams.get(NEXT_PARAM))
  const reason = describeLoginReason(searchParams.get(REASON_PARAM))

  const methods = useSignInMethods()
  const platformAvailable = methods.data?.sdu_platform.available === true
  const sduAvailable = methods.data?.sdu.available === true
  const noSduDoor = methods.data !== undefined && !platformAvailable && !sduAvailable
  const [emailToggled, setEmailToggled] = useState<boolean>()
  const emailOpen = emailToggled ?? false
  const [portalOpen, setPortalOpen] = useState(false)

  return (
    <AuthLayout
      title="Log in to BYTAN"
      panelHeadline="Pick up right where you left off."
      subtitle={
        <>
          <p>
            {noSduDoor
              ? 'Log in to see your courses, eligibility and timetable.'
              : 'Use your SDU portal account to see your courses, eligibility and timetable.'}
          </p>
          {arrivedViaRedirect ? <p>You need to log in to see this.</p> : null}
        </>
      }
      footer="BYTAN never submits a registration to the SDU portal."
    >
      {reason ? (
        <Alert
          tone={reason.tone}
          title={reason.title}
          action={
            reason.suggestEmail && !noSduDoor ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEmailToggled(true)}
              >
                Sign in with e-mail
              </Button>
            ) : undefined
          }
        >
          {reason.detail}
        </Alert>
      ) : null}

      {noSduDoor ? (
        <>
          <RedirectWhenAuthenticated />
          <LoginForm />
          {methods.data?.email_registration?.available ? (
            <p className="text-sm text-[var(--color-fg-muted)]">
              New to BYTAN?{' '}
              <Link
                to={REGISTER_PATH}
                className="font-medium text-[var(--color-primary)] underline underline-offset-4"
              >
                Create an account
              </Link>
            </p>
          ) : null}
        </>
      ) : methods.isLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="Checking sign-in options">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : (
        <>
          <RedirectWhenAuthenticated />
          {platformAvailable ? <SduPlatformButton /> : null}
          {platformAvailable && sduAvailable ? (
            <div className="space-y-5">
              <button
                type="button"
                aria-expanded={portalOpen}
                aria-controls="portal-signin"
                onClick={() => setPortalOpen(!portalOpen)}
                className="flex w-full items-center justify-between rounded-[var(--radius-sm)] text-sm font-medium text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]"
              >
                Use your SDU portal password instead
                <ChevronDown
                  className={cn(
                    'size-4 transition-transform duration-200',
                    portalOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>
              {portalOpen ? (
                <div id="portal-signin">
                  <SduSignInForm onUseEmail={() => setEmailToggled(true)} />
                </div>
              ) : null}
            </div>
          ) : null}
          {!platformAvailable && sduAvailable ? (
            <SduSignInForm onUseEmail={() => setEmailToggled(true)} />
          ) : null}
        </>
      )}

      {noSduDoor ? null : (
        <section className="space-y-5 border-t border-[var(--color-border)] pt-5">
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
          {emailOpen ? (
            <div id="email-signin">
              <LoginForm />
            </div>
          ) : null}
        </section>
      )}
    </AuthLayout>
  )
}
