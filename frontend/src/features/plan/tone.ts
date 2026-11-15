export type PlanTone = 'success' | 'warning' | 'danger' | 'accent' | 'muted'

/** Text colour per tone. A tone is always paired with an icon and words, never used alone. */
export const TONE_TEXT: Record<PlanTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger-ink',
  accent: 'text-accent-ink',
  muted: 'text-fg-muted',
}

/** Banner fill per tone. */
export const TONE_BOX: Record<PlanTone, string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger-ink',
  accent: 'bg-muted text-accent-ink',
  muted: 'bg-muted text-fg-2',
}

/** Every in-pane action keeps a 44px touch target on a phone. */
export const TOUCH = 'max-sm:min-h-11'
