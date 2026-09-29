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
    // A footer, not another block of fields: hairline above, the reason or confirmation on the
    // left where the eye finishes reading the form, Save on the right where a form ends.
    <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        {savedMessage ? (
          <p className="flex items-center gap-1.5 text-sm text-[var(--color-success)]">
            <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
            {savedMessage}
          </p>
        ) : showReason ? (
          <p id={reasonId} className="text-sm text-[var(--color-fg-muted)]">
            {disabledReason}
          </p>
        ) : (
          // Holds the row's shape while saving, so the button does not jump left.
          <span aria-hidden="true" />
        )}
        <Button
          type="submit"
          isLoading={isSaving}
          disabled={Boolean(disabledReason)}
          aria-describedby={showReason ? reasonId : undefined}
          // Full-width 44px on a phone (touch target); a compact trailing button above `sm`.
          className="w-full sm:h-9 sm:w-auto sm:px-4 sm:text-sm"
        >
          {isSaving ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <p className="sr-only" role="status">
        {savedMessage ?? ''}
      </p>
      {note ? <p className="text-xs text-[var(--color-fg-muted)]">{note}</p> : null}
      {children}
    </div>
  )
}
