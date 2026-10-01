import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { useRegisterAccount } from '@/features/auth/useRegisterAccount'
import { useRedirectWhenAuthenticated } from '@/features/auth/useRedirectWhenAuthenticated'
import { validateEmail, validateNewPassword } from '@/lib/validation'
import { LOGIN_PATH } from '@/routes/paths'

const LOGIN_LINK_CLASS = 'font-medium text-[var(--color-primary)] underline underline-offset-4'

export function RegisterForm() {
  const mutation = useRegisterAccount()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()

  const emailInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const isSubmitting = mutation.isPending
  const error = mutation.isError ? mutation.error : undefined
  const duplicateEmail = error?.code === 'email_already_registered'
  const closed = error?.code === 'registration_closed'
  const fieldErrors = error?.fieldErrors ?? {}
  const serverEmailError = fieldErrors.email
  const serverPasswordError = fieldErrors.password
  const hasFieldErrors = Boolean(serverEmailError || serverPasswordError)
  const otherError = error && !duplicateEmail && !closed && !hasFieldErrors ? error : undefined
  const validationWithoutField =
    otherError?.code === 'validation_error' || otherError?.status === 422

  useEffect(() => {
    if (closed || otherError) alertRef.current?.focus()
  }, [closed, otherError])

  useRedirectWhenAuthenticated()

  function handleEmailChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setEmail(value)
    if (emailError) setEmailError(validateEmail(value))
  }

  function handlePasswordChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setPassword(value)
    if (passwordError) setPasswordError(validateNewPassword(value))
  }

  function submit() {
    const nextEmailError = validateEmail(email)
    const nextPasswordError = validateNewPassword(password)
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

  const emailFieldError = duplicateEmail ? (
    <>
      An account with this e-mail already exists.{' '}
      <Link to={LOGIN_PATH} className={LOGIN_LINK_CLASS}>
        Log in instead
      </Link>
    </>
  ) : (
    (emailError ?? serverEmailError)
  )
  const passwordFieldError = passwordError ?? serverPasswordError

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSubmitting || undefined}
      className="space-y-5"
    >
      {closed ? (
        <div ref={alertRef} tabIndex={-1}>
          <Alert tone="danger" title="Registration is closed on this deployment">
            <Link to={LOGIN_PATH} className={LOGIN_LINK_CLASS}>
              Log in
            </Link>{' '}
            if you already have an account.
          </Alert>
        </div>
      ) : null}
      {otherError ? (
        <div ref={alertRef} tabIndex={-1}>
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
            {validationWithoutField
              ? 'Check your e-mail and password and try again.'
              : 'Something went wrong. Try again.'}
          </Alert>
        </div>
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
        hint="8 to 128 characters."
        error={passwordFieldError}
      >
        {(inputProps) => (
          <PasswordInput
            {...inputProps}
            ref={passwordInputRef}
            name="password"
            autoComplete="new-password"
            invalid={Boolean(passwordFieldError)}
            value={password}
            disabled={isSubmitting}
            onChange={handlePasswordChange}
            onBlur={() => setPasswordError(validateNewPassword(password))}
          />
        )}
      </FormField>

      <Button type="submit" isLoading={isSubmitting} className="group mt-1 w-full">
        {isSubmitting ? (
          'Creating account…'
        ) : (
          <>
            Create account
            <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-primary-fg)]/15 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        )}
      </Button>
    </form>
  )
}
