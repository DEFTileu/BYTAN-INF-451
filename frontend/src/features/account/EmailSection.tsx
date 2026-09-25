import { useRef, useState, type FormEvent } from 'react'

import type { AccountRead } from '@/api/generated'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { saveErrorsByField } from '@/features/account/saveError'
import { SaveErrorAlert } from '@/features/account/SaveErrorAlert'
import { SaveRow } from '@/features/account/SaveRow'
import { SettingsSection } from '@/features/account/SettingsSection'
import { useSaveErrorFocus } from '@/features/account/useSaveErrorFocus'
import { useUpdateEmail } from '@/features/account/useUpdateEmail'
import { validateEmail } from '@/lib/validation'

const FIELDS = ['email', 'current_password'] as const

function validateCurrentPassword(value: string): string | undefined {
  return value ? undefined : 'Enter your current password.'
}

/**
 * The login email, gated by the current password in this section — next to the thing it gates
 * (docs/design/account-settings.md, *2. Email*). The session survives the change, and the copy
 * says only that.
 */
export function EmailSection({ account }: { account: AccountRead }) {
  const mutation = useUpdateEmail()

  const [email, setEmail] = useState(account.email)
  const [password, setPassword] = useState('')
  const [emailError, setEmailError] = useState<string>()
  const [passwordError, setPasswordError] = useState<string>()

  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  useSaveErrorFocus(
    mutation.error,
    FIELDS,
    { email: emailRef, current_password: passwordRef },
    alertRef,
  )

  const isSaving = mutation.isPending
  // The server normalizes (trim + lower-case) and matches case-insensitively, so a case-only
  // edit is not a change — and it gets its own reason, since "nothing changed" would look wrong.
  const unchanged = email.trim().toLowerCase() === account.email.toLowerCase()
  const disabledReason = unchanged
    ? email === account.email
      ? 'Nothing changed yet'
      : 'That is already your email address.'
    : undefined

  const serverErrors = saveErrorsByField(mutation.error, FIELDS)
  const alertError = mutation.error && !Object.keys(serverErrors).length ? mutation.error : null

  const shownEmailError = emailError ?? serverErrors.email
  const shownPasswordError = passwordError ?? serverErrors.current_password

  function retire() {
    if (mutation.isSuccess || mutation.isError) mutation.reset()
  }

  function submit() {
    const nextEmail = validateEmail(email)
    const nextPassword = validateCurrentPassword(password)
    setEmailError(nextEmail)
    setPasswordError(nextPassword)
    if (nextEmail) return emailRef.current?.focus()
    if (nextPassword) return passwordRef.current?.focus()

    mutation.mutate(
      { email: email.trim(), current_password: password },
      {
        onSuccess: (updated) => {
          // Show the address as stored, and never keep a password in the DOM after it is used.
          setEmail(updated.email)
          setPassword('')
        },
      },
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  return (
    <SettingsSection id="email" title="Email" description={`You sign in with ${account.email}.`}>
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSaving || undefined}
        className="space-y-4"
      >
        {alertError ? (
          <SaveErrorAlert
            alertRef={alertRef}
            title="Could not change your email"
            error={alertError}
            onRetry={submit}
          />
        ) : null}

        <FormField id="new-email" label="New email" error={shownEmailError}>
          {(inputProps) => (
            <Input
              {...inputProps}
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="email"
              invalid={Boolean(shownEmailError)}
              value={email}
              disabled={isSaving}
              onChange={(event) => {
                setEmail(event.target.value)
                retire()
                if (emailError) setEmailError(validateEmail(event.target.value))
              }}
              onBlur={() => setEmailError(validateEmail(email))}
            />
          )}
        </FormField>

        <FormField id="email-current-password" label="Current password" error={shownPasswordError}>
          {(inputProps) => (
            <PasswordInput
              {...inputProps}
              ref={passwordRef}
              name="current_password"
              autoComplete="current-password"
              invalid={Boolean(shownPasswordError)}
              value={password}
              disabled={isSaving}
              onChange={(event) => {
                setPassword(event.target.value)
                retire()
                if (passwordError) setPasswordError(validateCurrentPassword(event.target.value))
              }}
              onBlur={() => setPasswordError(validateCurrentPassword(password))}
            />
          )}
        </FormField>

        <SaveRow
          id="email"
          isSaving={isSaving}
          disabledReason={disabledReason}
          savedMessage={mutation.isSuccess ? 'Email saved' : undefined}
          note="You stay signed in. Next time you log in, use your new email address."
        />
      </form>
    </SettingsSection>
  )
}
