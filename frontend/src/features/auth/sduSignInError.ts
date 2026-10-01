import type { ApiError } from '@/api/client'
import { STUDENT_NUMBER_HINT } from '@/features/auth/studentNumber'

export interface SduErrorCopy {
  title: string
  detail?: string
  /** Offer "Sign in with e-mail" — the address is taken by an e-mail account. */
  suggestEmail?: boolean
}

export function describeSduError(error: ApiError, step: 'credentials' | 'code'): SduErrorCopy {
  switch (error.code) {
    case 'invalid_credentials':
      return step === 'code'
        ? { title: "That code didn't work.", detail: 'Enter your details to start again.' }
        : { title: 'Incorrect student number or password.' }
    case 'sdu_source_disabled':
    case 'sdu_sign_in_closed':
      return { title: 'SDU sign-in is currently unavailable.' }
    case 'local_account_exists':
      return {
        title: 'An e-mail account already uses this address.',
        detail: 'Sign in with that e-mail account instead.',
        suggestEmail: true,
      }
    case 'validation_error':
      return {
        title: 'Check the details and try again.',
        detail: 'student_id' in error.fieldErrors ? STUDENT_NUMBER_HINT : undefined,
      }
    case 'sdu_session_expired':
      return { title: 'Your SDU session expired, sign in again.' }
    case 'data_unavailable':
      return { title: "The SDU portal isn't responding, try again." }
    default:
      return error.status === 503
        ? { title: "The SDU portal isn't responding, try again." }
        : {
            title: 'Could not sign in',
            detail: error.message || 'Something went wrong. Try again.',
          }
  }
}
