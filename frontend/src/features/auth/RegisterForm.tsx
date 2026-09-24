import { ArrowRight } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { useRegisterAccount } from '@/features/auth/useRegisterAccount'
import { LOGIN_PATH } from '@/routes/paths'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SDU_EMAIL_DOMAIN = '@sdu.edu.kz'

function validateEmail(value: string): string | undefined {
  if (!value.trim()) return 'Enter your email.'
  if (!EMAIL_PATTERN.test(value.trim())) return 'Enter a valid email address.'
  if (!value.trim().toLowerCase().endsWith(SDU_EMAIL_DOMAIN)) {
    return 'Use an @sdu.edu.kz email address.'
  }
  return undefined
}

function validatePassword(value: string): string | undefined {
  if (!value) return 'Enter a password.'
  if (value.length < 8) return 'Password must be at least 8 characters.'
  return undefined
}

/**
 * The register form (docs/design/auth-register-login.md §2).
 *
 * Owns its own field state and validation — this is the only place in the app with a form, so
 * there is no shared form primitive yet to delegate to (see the PR description for why this
 * does not introduce React Hook Form / Zod: neither is installed, and adding a form library for
 * one two-field form is a bigger call than this issue).
 */
export function RegisterForm() {
  const navigate = useNavigate()
  const mutation = useRegisterAccount()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)

  const isSubmitting = mutation.isPending
  const duplicateEmail = mutation.isError && mutation.error.code === 'email_already_registered'
  const otherError = mutation.isError && !duplicateEmail ? mutation.error : undefined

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

    mutation.mutate({ email: email.trim(), password }, { onSuccess: () => navigate(LOGIN_PATH) })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  const emailFieldError = duplicateEmail ? (
    <>
      This email is already registered.{' '}
      <Link
        to={LOGIN_PATH}
        className="font-medium text-[var(--color-primary)] underline underline-offset-4"
      >
        Log in instead
      </Link>
    </>
  ) : (
    emailError
  )

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSubmitting || undefined}
      className="space-y-5"
    >
      {otherError ? (
        <Alert
          tone="danger"
          title="Could not create your account"
          action={
            otherError.retryable ? (
              <Button type="button" variant="secondary" size="sm" onClick={submit}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {otherError.message || 'Something went wrong. Try again.'}
        </Alert>
      ) : null}

      <FormField id="email" label="Email" required error={emailFieldError}>
        {(inputProps) => (
          <Input
            {...inputProps}
            ref={emailInputRef}
            type="email"
            name="email"
            autoComplete="email"
            invalid={Boolean(emailFieldError)}
            value={email}
            disabled={isSubmitting}
            onChange={handleEmailChange}
            onBlur={() => setEmailError(validateEmail(email))}
          />
        )}
      </FormField>

      <FormField
        id="password"
        label="Password"
        required
        hint="At least 8 characters."
        error={passwordError}
      >
        {(inputProps) => (
          <PasswordInput
            {...inputProps}
            ref={passwordInputRef}
            name="password"
            autoComplete="new-password"
            invalid={Boolean(passwordError)}
            value={password}
            disabled={isSubmitting}
            onChange={handlePasswordChange}
            onBlur={() => setPasswordError(validatePassword(password))}
          />
        )}
      </FormField>

      <Button type="submit" isLoading={isSubmitting} className="group mt-1 w-full">
        {isSubmitting ? (
          'Creating account…'
        ) : (
          <>
            Create account
            {/* Nested affordance rather than a naked arrow beside the label. `aria-hidden` keeps
                the accessible name exactly "Create account". */}
            <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-primary-fg)]/15 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        )}
      </Button>
    </form>
  )
}
