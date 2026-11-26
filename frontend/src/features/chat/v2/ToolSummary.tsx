import { useId, useState } from 'react'

import type { ToolStatusV2, ToolTraceV2 } from '@/api/assistantV2'
import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'
import type { ChatStrings, ToolName } from './strings'

function StatusIcon({ status, t }: { status: ToolStatusV2; t: ChatStrings }) {
  const label = t.tools.status[status]
  switch (status) {
    case 'running':
      return <Icon name="spin" size={16} className="text-accent" label={label} />
    case 'ok':
      return <Icon name="check" size={16} className="text-success" label={label} />
    case 'insufficient_data':
      return <Icon name="alert" size={16} className="text-warning" label={label} />
    default:
      return <Icon name="alert" size={16} className="text-danger" label={label} />
  }
}

/** A tool the build knows has its own words; an unknown one shows under its raw name only. */
function words(t: ChatStrings, tool: ToolTraceV2): string | null {
  const known = t.tools.names[tool.name as ToolName]
  if (!known) return null
  return tool.status === 'running' ? known.running : known.done
}

/**
 * The rules the assistant ran, as one folded line: "Checked by rules · 3 steps". Open, each step has
 * its human words and, beside them, the rule's own name (the course defence needs the names, a
 * student does not). Rows keep their id, so a running step turns into its result in place.
 */
export function ToolSummary({ tools, t }: { tools: ToolTraceV2[]; t: ChatStrings }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  if (tools.length === 0) return null
  const working = tools.some((x) => x.status === 'running')
  return (
    <div className="flex flex-col items-start gap-1.5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        title={open ? t.tools.close : t.tools.open}
        onClick={() => setOpen((v) => !v)}
        className="press inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-left text-xs text-fg-2 hover:border-accent-soft max-sm:h-9"
      >
        {working ? (
          <Icon name="spin" size={16} className="text-accent" />
        ) : (
          <Icon name="check" size={16} className="text-success" />
        )}
        <span className="min-w-0">
          {working ? t.tools.working(tools.length) : t.tools.summary(tools.length)}
        </span>
        <Icon
          name="chevron"
          size={14}
          className={cn(
            'text-fg-faint transition-transform duration-200',
            open ? '-rotate-90' : 'rotate-90',
          )}
        />
      </button>
      {open && (
        <ol
          id={panel}
          className="m-0 flex w-full list-none flex-col gap-1 rounded-xl bg-bg px-3 py-2"
        >
          {tools.map((tool) => {
            const text = words(t, tool)
            return (
              <li key={tool.id} className="flex min-h-6 flex-wrap items-center gap-x-2 text-xs">
                <StatusIcon status={tool.status} t={t} />
                {text && <span className="text-fg">{text}</span>}
                <code className="font-mono text-fg-muted" title={t.tools.rule}>
                  {tool.name}
                </code>
                {tool.status !== 'ok' && tool.status !== 'running' && tool.note && (
                  <span className="min-w-0 basis-full pl-6 text-fg-muted">{tool.note}</span>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
