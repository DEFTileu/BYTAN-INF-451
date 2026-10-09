import { BookOpen, CalendarDays, ClipboardCheck, List, ShieldCheck } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { assistantToolsCopy, type AssistantTool } from './assistantToolsCopy'

const ACTIONS = [
  { tool: 'list_courses', icon: BookOpen },
  { tool: 'list_sections', icon: List },
  { tool: 'check_eligibility', icon: ShieldCheck },
  { tool: 'build_timetable', icon: CalendarDays },
  { tool: 'check_draft', icon: ClipboardCheck },
] satisfies Array<{ tool: AssistantTool; icon: typeof BookOpen }>

export function AssistantToolActions({
  id,
  language,
  disabledReason,
  onRun,
  onClose,
}: {
  id: string
  language: string
  disabledReason?: string
  onRun: (tool: AssistantTool) => void
  onClose: () => void
}) {
  const copy = assistantToolsCopy(language)
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="mb-2 space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={`${id}-heading`} className="text-sm font-semibold">
        {copy.heading}
      </h2>
      {disabledReason ? (
        <p id={`${id}-disabled`} className="text-xs text-[var(--color-fg-muted)]">
          {disabledReason}
        </p>
      ) : null}
      <div role="group" aria-label={copy.heading} className="grid gap-2 sm:grid-cols-2">
        {ACTIONS.map(({ tool, icon: Icon }) => (
          <Button
            key={tool}
            variant="secondary"
            disabled={Boolean(disabledReason)}
            aria-label={copy.actions[tool].label}
            aria-describedby={`${id}-${tool}-hint${disabledReason ? ` ${id}-disabled` : ''}`}
            className="h-auto min-h-11 justify-start px-3 py-2 text-left text-sm"
            onClick={() => onRun(tool)}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block">{copy.actions[tool].label}</span>
              <span
                id={`${id}-${tool}-hint`}
                className="block text-xs font-normal text-[var(--color-fg-muted)]"
              >
                {copy.actions[tool].hint}
              </span>
            </span>
          </Button>
        ))}
      </div>
    </section>
  )
}
