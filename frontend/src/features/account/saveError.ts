import type { ApiError } from '@/api/client'

/**
 * Which of a section's fields a failed save belongs to, with the message each shows — the
 * per-field vs whole-form split in docs/design/account-settings.md (*Save failure*). The one place
 * a server error becomes a field error on this screen; a section shows its `Alert` only when this
 * returns nothing.
 *
 * `invalid_credentials` is deliberately mapped onto `Current password`: the request is
 * authenticated and `current_password` is the only credential in the body, so there is nothing
 * left for a generic message to protect (the spec's *On attributing `invalid_credentials`*).
 * Validation errors carry the field the server named (`ApiError.fieldErrors`, which also covers
 * FastAPI's 422 shape), shown verbatim.
 */
export function saveErrorsByField<Field extends string>(
  error: ApiError | null,
  fields: readonly Field[],
): Partial<Record<Field, string>> {
  if (!error) return {}
  const has = (field: string): field is Field => (fields as readonly string[]).includes(field)

  if (error.code === 'invalid_credentials' && has('current_password')) {
    return { current_password: 'That is not your current password.' } as Partial<
      Record<Field, string>
    >
  }
  if (error.code === 'email_already_registered' && has('email')) {
    return { email: 'That email is already registered to another account.' } as Partial<
      Record<Field, string>
    >
  }
  return Object.fromEntries(
    Object.entries(error.fieldErrors).filter(([field]) => has(field)),
  ) as Partial<Record<Field, string>>
}

/** The first field, in the section's own order, that a failed save put an error on. */
export function firstFieldWithError<Field extends string>(
  errors: Partial<Record<Field, string>>,
  fields: readonly Field[],
): Field | undefined {
  return fields.find((field) => errors[field])
}
