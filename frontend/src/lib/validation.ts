/**
 * Account-credential rules shared by every form that sets or checks an email or a password.
 *
 * These were copied verbatim in `LoginForm` and `RegisterForm`; the settings screen is the third
 * caller, which is where they moved here instead of being copied again
 * (docs/design/account-settings.md, *Component mapping → New*). Moving them did not change them:
 * the strings and the order of the checks are exactly what the two auth forms shipped.
 *
 * They restate server rules rather than invent them — the SDU domain is `app.core.email`, the
 * password floor is `RegisterRequest`/`AccountPasswordUpdate`'s `min_length=8`. A rule enforced
 * here and not on the server would disappear the moment anything else called the API; a rule
 * *looser* than the server's lets a value through that the server then rejects in a shape the
 * student never sees next to the field.
 */

/**
 * The address shape Pydantic's `EmailStr` (email-validator) accepts, as far as it matters here:
 * a dot-separated local part with no leading, trailing or doubled dot, and a domain of
 * dot-separated labels. Deliberately not stricter than that — a non-ASCII local part is valid to
 * the server, and refusing it here would stop an existing account logging in.
 */
const LOCAL_ATOM = '[^\\s@.()<>\\[\\]\\\\,;:"]+'
const DOMAIN_LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?'
const EMAIL_PATTERN = new RegExp(
  `^${LOCAL_ATOM}(?:\\.${LOCAL_ATOM})*@${DOMAIN_LABEL}(?:\\.${DOMAIN_LABEL})+$`,
)
const SDU_EMAIL_DOMAIN = '@sdu.edu.kz'

/** `RegisterRequest.password` / `AccountPasswordUpdate.new_password`: `min_length=8`. */
export const PASSWORD_MIN_LENGTH = 8

/**
 * Length as the server counts it. Pydantic's `min_length`/`max_length` on a `str` count Python
 * characters — code points — while `String.length` counts UTF-16 units, so an emoji is 2 here and
 * 1 there. Every length rule on the client goes through this.
 */
export function characterCount(value: string): number {
  return [...value].length
}

/** Non-empty, email-shaped, and an `@sdu.edu.kz` address. */
export function validateEmail(value: string): string | undefined {
  if (!value.trim()) return 'Enter your email.'
  if (!EMAIL_PATTERN.test(value.trim())) return 'Enter a valid email address.'
  if (!value.trim().toLowerCase().endsWith(SDU_EMAIL_DOMAIN)) {
    return 'Use an @sdu.edu.kz email address.'
  }
  return undefined
}

/**
 * A password being *chosen* (not one being checked): non-empty and at least
 * {@link PASSWORD_MIN_LENGTH} characters. `emptyMessage` lets a caller name the field it asks for
 * ("a password" at registration, "a new password" in settings) without forking the rule.
 */
export function validateNewPassword(
  value: string,
  emptyMessage = 'Enter a password.',
): string | undefined {
  if (!value) return emptyMessage
  if (characterCount(value) < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  }
  return undefined
}
