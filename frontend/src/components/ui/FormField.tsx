import { CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { Label } from '@/components/ui/Label'

export interface FormFieldInputProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  required?: boolean
}

/**
 * Wires a label, an input, and one of a hint or an error together, so no screen assembles
 * `aria-describedby` by hand.
 *
 * `error` is `ReactNode`, not `string` — BYTAN-12's duplicate-email error needs an inline
 * "Log in instead" link on the same line as the message (docs/design/auth-register-login.md
 * §2, "Validation / errors — server-side"). The design spec's primitive contract (§1.3) types
 * it as `string`; a plain string is still valid `ReactNode`, so every caller that only has text
 * is unaffected, and the one caller that needs a link is no longer blocked. Called out in the
 * PR description as a deliberate, minimal deviation.
 */
export function FormField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: ReactNode
  required?: boolean
  children: (inputProps: FormFieldInputProps) => ReactNode
}) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden="true" className="text-[var(--color-danger)]">
            {' '}
            *
          </span>
        ) : null}
      </Label>

      {children({
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        required,
      })}

      {error ? (
        <p
          id={errorId}
          className="flex items-start gap-1 text-sm text-[var(--color-danger)]"
          aria-live="polite"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={hintId} className="text-sm text-[var(--color-fg-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
