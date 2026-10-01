import { SDU_SESSION_EXPIRED_REASON } from '@/routes/paths'

export interface LoginReasonCopy {
  tone: 'warning' | 'danger'
  title: string
  detail?: string
  /** Offer "Sign in with e-mail" — the address is taken by an e-mail account. */
  suggestEmail?: boolean
}

const REASONS: Record<string, LoginReasonCopy> = {
  [SDU_SESSION_EXPIRED_REASON]: {
    tone: 'warning',
    title: 'Your SDU session expired, sign in again.',
  },
  sdu_platform_denied: { tone: 'danger', title: 'You cancelled sign-in on SDU Platform.' },
  sdu_platform_failed: { tone: 'danger', title: "SDU Platform sign-in didn't work, try again." },
  sdu_platform_state_invalid: { tone: 'danger', title: 'That sign-in link expired, start again.' },
  sdu_platform_unavailable: { tone: 'danger', title: 'SDU Platform is currently unavailable.' },
  sdu_source_disabled: { tone: 'danger', title: 'SDU sign-in is currently unavailable.' },
  sdu_sign_in_closed: { tone: 'danger', title: 'SDU sign-in is currently unavailable.' },
  local_account_exists: {
    tone: 'danger',
    title: 'An e-mail account already uses this address.',
    detail: 'Sign in with that e-mail account instead.',
    suggestEmail: true,
  },
  sdu_email_conflict: {
    tone: 'danger',
    title: 'Another SDU account in BYTAN already uses your SDU e-mail.',
    detail: 'Contact a BYTAN admin to sort it out.',
  },
}

export function describeLoginReason(reason: string | null): LoginReasonCopy | undefined {
  return reason ? REASONS[reason] : undefined
}
