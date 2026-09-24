import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { useAuth } from '@/features/auth/useAuth'
import { useLogin } from '@/features/auth/useLogin'
import { resolveNextPath } from '@/lib/nextPath'
import { NEXT_PARAM } from '@/routes/paths'

const LOGIN_ERROR_ID = 'login-error'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SDU_EMAIL_DOMAIN = '@sdu.edu.kz'

// Login can't validate credentials, but it can reject malformed or non-SDU email addresses.
function validateEmail(value: string): string | undefined {
  if (!value.trim()) return 'Enter your email.'
  if (!EMAIL_PATTERN.test(value.trim())) return 'Enter a valid email address.'
  if (!value.trim().toLowerCase().endsWith(SDU_EMAIL_DOMAIN)) {
    return 'Use an @sdu.edu.kz email address.'
  }
  return undefined
}

function validatePassword(value: string): string | undefined {
  if (!value) return 'Enter your password.'
  return undefined
}

/**
 * The login form (docs/design/auth-register-login.md §3).
 *
 * Owns its own field state and validation, the same idiom `RegisterForm` uses (plain `useState` +
 * pure validators — neither React Hook Form nor Zod is installed, and this is a two-field form).
 *
 * The load-bearing rule here is the generic-credentials error: whether the server says the email
 * is unknown or the password is wrong, both arrive as the same `invalid_credentials` code, and
 * this component renders the exact same string either way. It never branches on anything else to
 * change that copy.
 */
export function LoginForm() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mutation = useLogin()
  const { isAuthenticated } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const isSubmitting = mutation.isPending
  const invalidCredentials = mutation.isError && mutation.error.code === 'invalid_credentials'
  const otherError = mutation.isError && !invalidCredentials ? mutation.error : undefined

  // Focus is on the submit button when a login error arrives (not mid-typing in a field), so
  // moving focus to the alert is safe here and lets a screen-reader user land where the error is
  // announced — §3 accessibility notes.
  useEffect(() => {
    if (mutation.isError) {
      alertRef.current?.focus()
    }
  }, [mutation.isError, mutation.error])

  // Redirect once the *session* is authenticated, not the instant the mutation resolves: a login
  // mutation's own onSuccess fires before TanStack Query's cache-update notification reaches this
  // component (the notify manager defers it), so navigating from `mutate()`'s onSuccess would race
  // ahead of `isAuthenticated` flipping true and bounce straight back to `/login` via
  // `ProtectedRoute`. Driving the redirect off `isAuthenticated` itself sidesteps that race — and,
  // as a side effect, also sends an already-authenticated visitor away from `/login` if they land
  // on it directly.
  useEffect(() => {
    if (isAuthenticated) {
      navigate(resolveNextPath(searchParams.get(NEXT_PARAM)), { replace: true })
    }
  }, [isAuthenticated, navigate, searchParams])

  function handleEmailChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setEmail(value)
    if (emailError) setEmailError(validateEmail(value))
  }

  function handlePasswordChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setPassword(value)
    if (passwordError) setPasswordError(validatePassword(value))
  }

  function submit() {
    const nextEmailError = validateEmail(email)
    const nextPasswordError = validatePassword(password)
    setEmailError(nextEmailError)
    setPasswordError(nextPasswordError)

    if (nextEmailError) {
      emailInputRef.current?.focus()
      return
    }
    if (nextPasswordError) {
      passwordInputRef.current?.focus()
      return
    }

    mutation.mutate({ email: email.trim(), password })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  // Both fields are marked invalid and pointed at the same alert id when the failure is
  // "incorrect email or password" — never just one, so the association itself carries no
  // information about which field was the problem (§3, "The generic-error rule").
  const emailInvalid = Boolean(emailError) || invalidCredentials
  const passwordInvalid = Boolean(passwordError) || invalidCredentials
  const emailDescribedBy = emailError
    ? 'email-error'
    : invalidCredentials
      ? LOGIN_ERROR_ID
      : undefined
  const passwordDescribedBy = passwordError
    ? 'password-error'
    : invalidCredentials
      ? LOGIN_ERROR_ID
      : undefined

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSubmitting || undefined}
      className="space-y-5"
    >
      {mutation.isError ? (
        <div ref={alertRef} tabIndex={-1} id={invalidCredentials ? LOGIN_ERROR_ID : undefined}>
          {invalidCredentials ? (
            <Alert tone="danger" title="Incorrect email or password." />
          ) : (
            <Alert
              tone="danger"
              title="Could not log in"
              action={
                otherError?.retryable ? (
                  <Button type="button" variant="secondary" size="sm" onClick={submit}>
                    Try again
                  </Button>
                ) : undefined
              }
            >
              {otherError?.message || 'Something went wrong. Try again.'}
            </Alert>
          )}
        </div>
      ) : null}

      <FormField id="email" label="Email" required error={emailError}>
        {(inputProps) => (
          <Input
            {...inputProps}
            ref={emailInputRef}
            type="email"
            name="email"
            autoComplete="email"
            invalid={emailInvalid}
            aria-invalid={emailInvalid || undefined}
            aria-describedby={emailDescribedBy}
            value={email}
            disabled={isSubmitting}
            onChange={handleEmailChange}
            onBlur={() => setEmailError(validateEmail(email))}
          />
        )}
      </FormField>

      <FormField id="password" label="Password" required error={passwordError}>
        {(inputProps) => (
          <PasswordInput
            {...inputProps}
            ref={passwordInputRef}
            name="password"
            autoComplete="current-password"
            invalid={passwordInvalid}
            aria-invalid={passwordInvalid || undefined}
            aria-describedby={passwordDescribedBy}
            value={password}
            disabled={isSubmitting}
            onChange={handlePasswordChange}
            onBlur={() => setPasswordError(validatePassword(password))}
          />
        )}
      </FormField>

      <Button type="submit" isLoading={isSubmitting} className="group mt-1 w-full">
        {isSubmitting ? (
          'Logging in…'
        ) : (
          <>
            Log in
            {/* Nested affordance rather than a naked arrow beside the label. `aria-hidden` keeps
                the accessible name exactly "Log in". */}
            <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-primary-fg)]/15 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        )}
      </Button>
    </form>
  )
}
