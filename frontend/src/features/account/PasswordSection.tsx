import { useRef, useState, type FormEvent } from 'react'

import { FormField } from '@/components/ui/FormField'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { saveErrorsByField } from '@/features/account/saveError'
import { SaveErrorAlert } from '@/features/account/SaveErrorAlert'
import { SaveRow } from '@/features/account/SaveRow'
import { SettingsSection } from '@/features/account/SettingsSection'
import { useSaveErrorFocus } from '@/features/account/useSaveErrorFocus'
import { useUpdatePassword } from '@/features/account/useUpdatePassword'
import { characterCount, validateNewPassword } from '@/lib/validation'

const FIELDS = ['current_password', 'new_password', 'confirm'] as const
type Field = (typeof FIELDS)[number]
type Values = Record<Field, string>
type Errors = Partial<Record<Field, string>>

/** `AccountPasswordUpdate.new_password`'s `max_length=128`. */
const PASSWORD_MAX_LENGTH = 128

const EMPTY: Values = { current_password: '', new_password: '', confirm: '' }

function validate(field: Field, values: Values): string | undefined {
  switch (field) {
    case 'current_password':
      return values.current_password ? undefined : 'Enter your current password.'
    case 'new_password':
      if (characterCount(values.new_password) > PASSWORD_MAX_LENGTH) {
        return `Password can be at most ${PASSWORD_MAX_LENGTH} characters.`
      }
      return validateNewPassword(values.new_password, 'Enter a new password.')
    case 'confirm':
      if (!values.confirm) return 'Enter the new password again.'
      // Tied to the confirm field only — the new password may well be the right one.
      return values.confirm === values.new_password ? undefined : 'The two passwords do not match.'
  }
}

const LABELS: Record<Field, { label: string; autoComplete: string; hint?: string }> = {
  current_password: { label: 'Current password', autoComplete: 'current-password' },
  new_password: {
    label: 'New password',
    autoComplete: 'new-password',
    hint: 'At least 8 characters.',
  },
  confirm: { label: 'Confirm new password', autoComplete: 'new-password' },
}

/**
 * Change the password: current, new, and a confirmation — kept because BYTAN has no reset flow,
 * so a mistyped new password would lock the student out (docs/design/account-settings.md,
 * *3. Password*). Each field keeps its own reveal toggle. A success clears all three; a failure
 * clears none.
 */
export function PasswordSection() {
  const mutation = useUpdatePassword()
  const [values, setValues] = useState<Values>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})

  const refs = {
    current_password: useRef<HTMLInputElement>(null),
    new_password: useRef<HTMLInputElement>(null),
    confirm: useRef<HTMLInputElement>(null),
  }
  const alertRef = useRef<HTMLDivElement>(null)
  useSaveErrorFocus(mutation.error, FIELDS, refs, alertRef)

  const isSaving = mutation.isPending
  const isDirty = FIELDS.some((field) => values[field] !== '')

  const serverErrors = saveErrorsByField(mutation.error, FIELDS)
  const alertError = mutation.error && !Object.keys(serverErrors).length ? mutation.error : null

  function change(field: Field, value: string) {
    const next = { ...values, [field]: value }
    setValues(next)
    if (mutation.isSuccess || mutation.isError) mutation.reset()
    // A field already showing an error re-validates as it is typed, so the message clears once
    // fixed. The confirm field also follows the new password it is compared against.
    const recheck = FIELDS.filter(
      (key) => errors[key] && (key === field || (key === 'confirm' && field === 'new_password')),
    )
    if (recheck.length) {
      setErrors((current) => ({
        ...current,
        ...Object.fromEntries(recheck.map((key) => [key, validate(key, next)])),
      }))
    }
  }

  function submit() {
    const next: Errors = {}
    for (const field of FIELDS) next[field] = validate(field, values)
    setErrors(next)
    const firstInvalid = FIELDS.find((field) => next[field])
    if (firstInvalid) return refs[firstInvalid].current?.focus()

    mutation.mutate(
      { current_password: values.current_password, new_password: values.new_password },
      { onSuccess: () => setValues(EMPTY) },
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  return (
    <SettingsSection
      id="password"
      title="Password"
      description="Changing your password needs your current one."
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-busy={isSaving || undefined}
        className="space-y-4"
      >
        {alertError ? (
          <SaveErrorAlert
            alertRef={alertRef}
            title="Could not change your password"
            error={alertError}
            onRetry={submit}
          />
        ) : null}

        {FIELDS.map((field) => {
          const error = errors[field] ?? serverErrors[field]
          const { label, autoComplete, hint } = LABELS[field]
          return (
            <FormField
              key={field}
              id={`password-${field.replace('_', '-')}`}
              label={label}
              hint={hint}
              error={error}
            >
              {(inputProps) => (
                <PasswordInput
                  {...inputProps}
                  ref={refs[field]}
                  name={field}
                  autoComplete={autoComplete}
                  invalid={Boolean(error)}
                  value={values[field]}
                  disabled={isSaving}
                  onChange={(event) => change(field, event.target.value)}
                  onBlur={() =>
                    setErrors((current) => ({ ...current, [field]: validate(field, values) }))
                  }
                />
              )}
            </FormField>
          )
        })}

        <SaveRow
          id="password"
          isSaving={isSaving}
          disabledReason={isDirty ? undefined : 'Nothing changed yet'}
          savedMessage={mutation.isSuccess ? 'Password changed' : undefined}
          note="You stay signed in on this device. Any other device where you are signed in stays signed in too."
        />
      </form>
    </SettingsSection>
  )
}
