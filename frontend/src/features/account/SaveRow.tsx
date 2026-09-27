import { CircleCheck } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/Button'

/**
 * A section's footer: its one primary control, why it is disabled (in words, beside it), the
 * confirmation line after a save, and any static note the section has to state.
 *
 * `Save` is disabled for exactly two reasons — nothing changed (`disabledReason`), or this
 * section's own request is in flight (`isSaving`, where the label says so). Never for an invalid
 * value: pressing it is how the student gets told what is wrong.
 *
 * The confirmation is visible text with an icon, and is also written into an always-mounted
 * visually-hidden `role="status"`, because it arrives while focus sits on the button that started
 * it and nothing about it would otherwise be announced.
 */
export function SaveRow({
  id,
  isSaving,
  disabledReason,
  savedMessage,
  note,
  children,
}: {
  id: string
  isSaving: boolean
  disabledReason?: string
  savedMessage?: string
  note?: string
  children?: ReactNode
}) {
  const reasonId = `${id}-save-reason`
  const showReason = Boolean(disabledReason) && !isSaving && !savedMessage

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <Button
          type="submit"
          isLoading={isSaving}
          disabled={Boolean(disabledReason)}
          aria-describedby={showReason ? reasonId : undefined}
          className="w-full sm:w-auto"
        >
          {isSaving ? 'Saving…' : 'Save'}
        </Button>
        {savedMessage ? (
          <p className="flex items-center gap-1.5 text-sm text-[var(--color-success)]">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            {savedMessage}
          </p>
        ) : showReason ? (
          <p id={reasonId} className="text-sm text-[var(--color-fg-muted)]">
            {disabledReason}
          </p>
        ) : null}
      </div>
      <p className="sr-only" role="status">
        {savedMessage ?? ''}
      </p>
      {note ? <p className="text-sm text-[var(--color-fg-muted)]">{note}</p> : null}
      {children}
    </div>
  )
}
