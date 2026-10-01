const SDU_EMAIL_DOMAINS = /@(stu\.)?sdu\.edu\.kz$/i

/** Mirrors the backend's `student_id` constraint, so a bad value never costs a round trip. */
const STUDENT_NUMBER = /^[A-Za-z0-9._-]{1,32}$/

export const STUDENT_NUMBER_HINT = 'Enter your student number only, e.g. 240103112'

/** Trims, and reduces an SDU e-mail address to its local part. */
export function normalizeStudentNumber(input: string): string {
  const trimmed = input.trim()
  return SDU_EMAIL_DOMAINS.test(trimmed) ? trimmed.replace(SDU_EMAIL_DOMAINS, '') : trimmed
}

export function isValidStudentNumber(value: string): boolean {
  return STUDENT_NUMBER.test(value)
}
