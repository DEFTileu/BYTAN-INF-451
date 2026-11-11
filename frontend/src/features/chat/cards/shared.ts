/** What every card may do: know the student's plan (course colours) and limit, and send a follow-up message. */
export interface CardActions {
  plan: string[]
  limit: number
  onSend: (text: string) => void
}

export const cardSurface = 'overflow-hidden rounded-2xl border border-line bg-surface'
