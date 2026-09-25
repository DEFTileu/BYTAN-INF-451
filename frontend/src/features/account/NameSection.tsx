import { useRef, useState, type FormEvent } from 'react'

import type { AccountRead } from '@/api/generated'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { saveErrorsByField } from '@/features/account/saveError'
import { SaveErrorAlert } from '@/features/account/SaveErrorAlert'
import { SaveRow } from '@/features/account/SaveRow'
import { SettingsSection } from '@/features/account/SettingsSection'
import { useSaveErrorFocus } from '@/features/account/useSaveErrorFocus'
import { useUpdateName } from '@/features/account/useUpdateName'
import { characterCount } from '@/lib/validation'

const FIELDS = ['first_name', 'last_name'] as const

/** `NAME_MAX_LENGTH` in `backend/app/schemas/account.py`, and `accounts.first_name`'s `String(80)`. */
const NAME_MAX_LENGTH = 80

/** Length is the only rule. A character-class rule would reject real names (apostrophes, scripts). */
function validateName(value: string, label: string): string | undefined {
  if (characterCount(value.trim()) > NAME_MAX_LENGTH) {
    return `${label} can be at most ${NAME_MAX_LENGTH} characters.`
  }
  return undefined
}

/**
 * First and last name — both optional, and both empty is a valid save that removes the name
 * (docs/design/account-settings.md, *1. Name*). A cleared field is sent as `null`, not `""`.
 */
export function NameSection({ account }: { account: AccountRead }) {
  const mutation = useUpdateName()
  const saved = { first: account.first_name ?? '', last: account.last_name ?? '' }

  const [first, setFirst] = useState(saved.first)
  const [last, setLast] = useState(saved.last)
  const [firstError, setFirstError] = useState<string>()
  const [lastError, setLastError] = useState<string>()

  const firstRef = useRef<HTMLInputElement>(null)
  const lastRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  useSaveErrorFocus(mutation.error, FIELDS, { first_name: firstRef, last_name: lastRef }, alertRef)

  const isSaving = mutation.isPending
  const isDirty = first.trim() !== saved.first || last.trim() !== saved.last

  function edit(setValue: (value: string) => void, value: string) {
    setValue(value)
    // Editing again retires the last save's outcome, success or failure.
    if (mutation.isSuccess || mutation.isError) mutation.reset()
  }

  function submit() {
    const nextFirst = validateName(first, 'First name')
    const nextLast = validateName(last, 'Last name')
    setFirstError(nextFirst)
    setLastError(nextLast)
    if (nextFirst) return firstRef.current?.focus()
    if (nextLast) return lastRef.current?.focus()

    mutation.mutate({ first_name: first.trim() || null, last_name: last.trim() || null })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  const removed = mutation.variables?.first_name === null && mutation.variables.last_name === null
  const savedMessage = mutation.isSuccess ? (removed ? 'Name removed' : 'Name saved') : undefined
  const serverErrors = saveErrorsByField(mutation.error, FIELDS)
  const alertError = mutation.error && !Object.keys(serverErrors).length ? mutation.error : null
  const shownFirstError = firstError ?? serverErrors.first_name
  const shownLastError = lastError ?? serverErrors.last_name

  return (
    <SettingsSection
      id="name"
      title="Name"
      description="Optional. BYTAN uses this to address you — it is never sent to the SDU portal."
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
            title="Could not save your name"
            error={alertError}
            onRetry={submit}
          />
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="first-name" label="First name" error={shownFirstError}>
            {(inputProps) => (
              <Input
                {...inputProps}
                ref={firstRef}
                name="first_name"
                autoComplete="given-name"
                invalid={Boolean(shownFirstError)}
                value={first}
                disabled={isSaving}
                onChange={(event) => {
                  edit(setFirst, event.target.value)
                  if (firstError) setFirstError(validateName(event.target.value, 'First name'))
                }}
                onBlur={() => setFirstError(validateName(first, 'First name'))}
              />
            )}
          </FormField>
          <FormField id="last-name" label="Last name" error={shownLastError}>
            {(inputProps) => (
              <Input
                {...inputProps}
                ref={lastRef}
                name="last_name"
                autoComplete="family-name"
                invalid={Boolean(shownLastError)}
                value={last}
                disabled={isSaving}
                onChange={(event) => {
                  edit(setLast, event.target.value)
                  if (lastError) setLastError(validateName(event.target.value, 'Last name'))
                }}
                onBlur={() => setLastError(validateName(last, 'Last name'))}
              />
            )}
          </FormField>
        </div>

        <SaveRow
          id="name"
          isSaving={isSaving}
          disabledReason={isDirty ? undefined : 'Nothing changed yet'}
          savedMessage={savedMessage}
        />
      </form>
    </SettingsSection>
  )
}
