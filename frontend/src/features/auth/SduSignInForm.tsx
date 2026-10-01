import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import type { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { describeSduError } from '@/features/auth/sduSignInError'
import {
  isValidStudentNumber,
  normalizeStudentNumber,
  STUDENT_NUMBER_HINT,
} from '@/features/auth/studentNumber'
import { useRedirectWhenAuthenticated } from '@/features/auth/useRedirectWhenAuthenticated'
import { useSduLogin, useSduVerify } from '@/features/auth/useSduSignIn'

type Step = 'credentials' | 'code'

/**
 * Sign in with the SDU portal account, in two steps when the portal e-mails a code.
 *
 * The password lives only in this component's state: it is resent with the code (the portal needs
 * username, password and code together) and cleared as soon as the flow ends — success, a failed
 * code, or "Start again". It is never written to storage, the URL or the query cache.
 */
export function SduSignInForm({
  disabled = false,
  onUseEmail,
}: {
  /** SDU sign-in is not available on this deployment; the fields stay visible but inert. */
  disabled?: boolean
  onUseEmail: () => void
}) {
  const loginMutation = useSduLogin()
  const verifyMutation = useSduVerify()
  useRedirectWhenAuthenticated()

  const [step, setStep] = useState<Step>('credentials')
  const [studentId, setStudentId] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [challengeId, setChallengeId] = useState('')
  const [error, setError] = useState<{ error: ApiError; step: Step }>()
  const [missing, setMissing] = useState<string>()
  const [studentIdError, setStudentIdError] = useState<string>()

  const studentIdRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)

  const isSubmitting = loginMutation.isPending || verifyMutation.isPending
  const inert = disabled || isSubmitting

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus()
  }, [step])

  useEffect(() => {
    if (error) alertRef.current?.focus()
  }, [error])

  function finish() {
    setPassword('')
    setCode('')
    setChallengeId('')
    loginMutation.reset()
    verifyMutation.reset()
  }

  function startAgain() {
    finish()
    setError(undefined)
    setMissing(undefined)
    setStep('credentials')
    loginMutation.reset()
    verifyMutation.reset()
  }

  function fail(apiError: ApiError, from: Step) {
    // A portal outage says nothing about the credentials, so "Try again" resubmits them.
    if (apiError.retryable && from === 'credentials') {
      setError({ error: apiError, step: from })
      return
    }
    finish()
    setError({ error: apiError, step: from })
    setStep('credentials')
  }

  function submitCredentials() {
    const number = normalizeStudentNumber(studentId)
    if (!number || !password) {
      setStudentIdError(undefined)
      setMissing('Enter your student number and portal password.')
      ;(number ? undefined : studentIdRef.current)?.focus()
      return
    }
    if (!isValidStudentNumber(number)) {
      setMissing(undefined)
      setStudentIdError(STUDENT_NUMBER_HINT)
      studentIdRef.current?.focus()
      return
    }
    setMissing(undefined)
    setStudentIdError(undefined)
    setError(undefined)
    setStudentId(number)
    loginMutation.mutate(
      { student_id: number, password },
      {
        onSuccess: (response) => {
          if (response.requires_2fa && response.challenge_id) {
            setChallengeId(response.challenge_id)
            setStep('code')
            loginMutation.reset()
          } else {
            finish()
          }
        },
        onError: (apiError) => fail(apiError, 'credentials'),
      },
    )
  }

  function submitCode() {
    if (!code.trim()) {
      setMissing('Enter the code from your e-mail.')
      codeRef.current?.focus()
      return
    }
    setMissing(undefined)
    verifyMutation.mutate(
      {
        student_id: normalizeStudentNumber(studentId),
        password,
        challenge_id: challengeId,
        code: code.trim(),
      },
      { onSuccess: finish, onError: (apiError) => fail(apiError, 'code') },
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step === 'code') submitCode()
    else submitCredentials()
  }

  const copy = error ? describeSduError(error.error, error.step) : undefined
  const retryable = error?.error.retryable && error.step === 'credentials'

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSubmitting || undefined}
      className="space-y-5"
    >
      {disabled ? (
        <Alert tone="info" title="SDU sign-in isn't available on this deployment.">
          Use the e-mail sign-in below.
        </Alert>
      ) : null}

      {copy ? (
        <div ref={alertRef} tabIndex={-1}>
          <Alert
            tone="danger"
            title={copy.title}
            action={
              copy.suggestEmail ? (
                <Button type="button" variant="secondary" size="sm" onClick={onUseEmail}>
                  Sign in with e-mail
                </Button>
              ) : retryable ? (
                <Button type="button" variant="secondary" size="sm" onClick={submitCredentials}>
                  Try again
                </Button>
              ) : undefined
            }
          >
            {copy.detail}
          </Alert>
        </div>
      ) : null}

      {step === 'credentials' ? (
        <>
          <FormField id="sdu-student-id" label="Student number" required error={studentIdError}>
            {(inputProps) => (
              <Input
                {...inputProps}
                ref={studentIdRef}
                invalid={Boolean(studentIdError)}
                name="username"
                inputMode="numeric"
                autoComplete="username"
                value={studentId}
                disabled={inert}
                onChange={(event) => setStudentId(event.target.value)}
              />
            )}
          </FormField>

          <FormField id="sdu-password" label="Portal password" required error={missing}>
            {(inputProps) => (
              <PasswordInput
                {...inputProps}
                name="password"
                autoComplete="current-password"
                invalid={Boolean(missing)}
                value={password}
                disabled={inert}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </FormField>
        </>
      ) : (
        <>
          <p className="text-sm text-[var(--color-fg-muted)]">
            We e-mailed a code to your SDU address. Enter it to finish signing in.
          </p>
          <FormField id="sdu-code" label="Code" required error={missing}>
            {(inputProps) => (
              <Input
                {...inputProps}
                ref={codeRef}
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                invalid={Boolean(missing)}
                value={code}
                disabled={inert}
                onChange={(event) => setCode(event.target.value)}
              />
            )}
          </FormField>
        </>
      )}

      <Button
        type="submit"
        isLoading={isSubmitting}
        disabled={disabled}
        className="group mt-1 w-full"
      >
        {isSubmitting ? (
          'Signing in…'
        ) : (
          <>
            {step === 'code' ? 'Verify code' : 'Sign in with SDU'}
            <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-primary-fg)]/15 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        )}
      </Button>

      {step === 'code' ? (
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={isSubmitting}
          onClick={startAgain}
        >
          Start again
        </Button>
      ) : null}
    </form>
  )
}
