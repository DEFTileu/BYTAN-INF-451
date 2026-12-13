import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { ApiError } from '@/api/http'
import { useSignIn, useSignInMethods } from '@/api/queries'
import { Icon } from '@/components/icons/Icon'
import { BrandMark, BrandWord } from '@/components/ui/BrandMark'
import { Button, Segmented } from '@/components/ui/primitives'
import { clearNotice, readNotice } from '@/features/auth/notice'
import { Backdrop } from '@/features/landing/Backdrop'
import { PlanCard } from '@/features/landing/PlanCard'
import { useMediaQuery } from '@/features/workspace/useMediaQuery'
import { cn } from '@/lib/cn'
import { LOGIN_PATH, REGISTER_PATH } from '@/routes/paths'

type Mode = 'login' | 'register'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const FIELD =
  'h-12 w-full rounded-[10px] border border-line-strong bg-surface px-3.5 text-fg placeholder:text-fg-faint focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-soft aria-invalid:border-danger'
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/i
const MIN_PASSWORD = 8
const FALLBACK_ERROR = 'Something went wrong. Try again.'
const SDU_FAILED = 'SDU sign-in failed. Try again.'
const SDU_EXPIRED = 'Your SDU session ended. Sign in with SDU again'

const TABS: { id: Mode; label: string }[] = [
  { id: 'register', label: 'Create account' },
  { id: 'login', label: 'Sign in' },
]

const SDU_FACTS = [
  'You enter your password on SDU Platform. BYTAN never sees it.',
  'Access is read-only: your profile, study plan and transcript.',
  'Nothing is ever submitted to the registration portal for you.',
]

/** The story steps the sample week on the brand panel walks through, and how long each stays. */
const DEMO = [0, 3, 4, 5, 6]
const DEMO_MS = 2800

/**
 * Cycles the sample week through `DEMO`. Stands on the finished week for reduced motion, and below
 * the desktop layout, where the week is not shown.
 */
function useDemoStep() {
  const shown = useMediaQuery('(min-width: 1024px)')
  const still = useMediaQuery('(prefers-reduced-motion: reduce)') || !shown
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (still) return
    const id = window.setInterval(() => setIndex((i) => (i + 1) % DEMO.length), DEMO_MS)
    return () => window.clearInterval(id)
  }, [still])
  return (still ? DEMO.at(-1) : DEMO[index]) ?? 0
}

function validate(email: string, password: string, register: boolean): string | null {
  if (!EMAIL.test(email.trim())) return 'Enter a valid email address.'
  if (!password) return 'Enter your password.'
  if (register && password.length < MIN_PASSWORD)
    return `Use at least ${MIN_PASSWORD} characters for your password.`
  return null
}

function messageOf(error: unknown): string {
  return (error instanceof ApiError && error.body?.message) || FALLBACK_ERROR
}

export function AuthPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate()
  const methods = useSignInMethods()
  // Email accounts use demo data; SDU sign-in connects the real student account.
  const email = methods.data?.email === true
  const register = mode === 'register'
  const demo = useDemoStep()
  if (register && methods.data && !email) return <Navigate to={LOGIN_PATH} replace />
  return (
    <div className="flex min-h-dvh flex-col bg-surface font-sans text-[15px] leading-normal text-fg lg:flex-row">
      <aside className="boot-wait relative isolate flex flex-col gap-8 overflow-hidden px-6 py-6 text-intro-fg lg:flex-[1.1] lg:justify-between lg:px-14 lg:py-8">
        <Backdrop className="inset-0 -z-10" />
        <Link
          to="/"
          className={cn(
            'flex items-center gap-2.5 self-start rounded-md no-underline text-intro-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-intro-check',
          )}
        >
          <BrandMark data-bi="tMark" className="h-6" />
          <BrandWord className="text-[21px]" />
        </Link>
        <div className="flex max-w-[540px] flex-col gap-6">
          <h2 className="font-landing text-[24px] leading-[1.1] font-semibold tracking-[-0.04em] sm:text-[32px] lg:text-[40px]">
            Your semester, without the conflicts.
          </h2>
          <div className="relative hidden lg:block">
            <div className="absolute -inset-6 -z-10 rounded-[48px] bg-intro-glow/30 blur-3xl" />
            <PlanCard played={demo} />
          </div>
        </div>
        <p className="hidden text-[13px] text-intro-line lg:block">
          The week above is sample data. Yours comes from your SDU record.
        </p>
      </aside>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className="anim-rise flex w-full max-w-[400px] flex-col gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-landing text-[24px] leading-[1.15] font-semibold tracking-[-0.03em] sm:text-[30px]">
              {register ? 'Create your account' : email ? 'Welcome back' : 'Sign in to BYTAN'}
            </h1>
            <p className="text-fg-muted">
              {register
                ? 'Create a demo account to plan with sample courses and student data.'
                : email
                  ? 'Pick up your plan where you left it.'
                  : 'Use your SDU Platform account. BYTAN builds your plan from your own record.'}
            </p>
          </div>
          {email && (
            <Segmented
              role="tablist"
              label="Account"
              height={40}
              items={TABS}
              value={mode}
              onChange={(id) => navigate(id === 'login' ? LOGIN_PATH : REGISTER_PATH)}
            />
          )}
          <AuthForm key={mode} mode={mode} email={email} />
        </div>
      </main>
    </div>
  )
}

/** Keyed by mode, so switching between create and sign in starts with empty fields and no stale error. */
function AuthForm({ mode, email: withEmail }: { mode: Mode; email: boolean }) {
  const navigate = useNavigate()
  const [notice] = useState(readNotice)
  useEffect(clearNotice, [])
  const methods = useSignInMethods()
  const signIn = useSignIn(mode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const register = mode === 'register'
  const message =
    problem ??
    (signIn.error ? messageOf(signIn.error) : null) ??
    (notice === 'sdu' ? SDU_FAILED : null) ??
    (notice === 'sdu_expired' ? SDU_EXPIRED : null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = validate(email, password, register)
    setProblem(invalid)
    if (invalid) return
    try {
      await signIn.mutateAsync({ email: email.trim(), password })
      navigate('/', { replace: true })
    } catch {
      // The failure is shown from signIn.error above the form.
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {message && (
        <p
          role="alert"
          className="rounded-[10px] border border-danger-line bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink"
        >
          {message}
        </p>
      )}

      {methods.data?.sdu && (
        <>
          <div className="flex flex-col gap-2">
            <a
              href="/api/auth/sdu/start"
              className={cn(
                'press flex h-[52px] items-center justify-center gap-2 rounded-xl bg-intro-mark font-medium text-white shadow-[0_0_40px_-8px_var(--color-intro-glow)] hover:bg-intro-glow',
                FOCUS,
              )}
            >
              <Icon name="cap" size={18} />
              Continue with SDU Platform
            </a>
            {withEmail && (
              <p className="text-center text-[13px] text-fg-muted">
                Recommended. Imports your study plan and transcript.
              </p>
            )}
          </div>
          {withEmail && (
            <div className="flex items-center gap-3 text-[13px] text-fg-subtle">
              <span className="h-px flex-1 bg-line" />
              or with email
              <span className="h-px flex-1 bg-line" />
            </div>
          )}
        </>
      )}

      {methods.data?.sdu && !withEmail && (
        <ul className="m-0 flex list-none flex-col gap-3 border-t border-line p-0 pt-6 text-sm text-fg-2">
          {SDU_FACTS.map((fact) => (
            <li key={fact} className="flex gap-2.5">
              <Icon name="check" size={16} className="mt-0.5 text-success" />
              {fact}
            </li>
          ))}
        </ul>
      )}

      {withEmail && (
        <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={FIELD}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder="••••••••"
              aria-describedby={register ? 'password-hint' : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={FIELD}
            />
            {register && (
              <span id="password-hint" className="text-[13px] text-fg-muted">
                At least 8 characters
              </span>
            )}
          </div>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={signIn.isPending}
            className={cn('h-[52px] w-full rounded-xl', FOCUS)}
          >
            {signIn.isPending
              ? register
                ? 'Creating account…'
                : 'Signing in…'
              : register
                ? 'Create account'
                : 'Sign in'}
          </Button>
        </form>
      )}

      {withEmail && (
        <p className="text-center text-sm text-fg-muted">
          {register ? 'Already have an account?' : 'New to BYTAN?'}{' '}
          <Link
            to={register ? LOGIN_PATH : REGISTER_PATH}
            className={cn('rounded px-1 py-1 font-medium text-accent-ink hover:underline', FOCUS)}
          >
            {register ? 'Sign in' : 'Create one'}
          </Link>
        </p>
      )}
    </div>
  )
}
