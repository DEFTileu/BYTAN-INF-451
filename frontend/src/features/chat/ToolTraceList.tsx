import { Icon } from '@/components/icons/Icon'
import type { ToolStatus, ToolTrace } from '@/api/types'

const LABEL: Record<ToolStatus, string> = {
  running: 'Running',
  ok: 'Done',
  insufficient_data: 'Needs data',
  error: 'Failed',
}

function StatusIcon({ status }: { status: ToolStatus }) {
  switch (status) {
    case 'running':
      return <Icon name="spin" size={16} className="text-accent" label={LABEL[status]} />
    case 'ok':
      return <Icon name="check" size={16} className="text-success" label={LABEL[status]} />
    case 'insufficient_data':
      return <Icon name="alert" size={16} className="text-warning" label={LABEL[status]} />
    case 'error':
      return <Icon name="alert" size={16} className="text-danger" label={LABEL[status]} />
  }
}

/** The rules the assistant ran, one row each. Rows keep their id, so a running row turns into its result in place. */
export function ToolTraceList({ tools }: { tools: ToolTrace[] }) {
  if (tools.length === 0) return null
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-bg px-3 py-2" aria-label="Checked by rules">
      {tools.map((tool, i) => (
        <div
          key={tool.id}
          className="anim-rise flex min-h-6 items-center gap-2 text-xs text-fg-muted"
          style={{ animationDelay: `${i * 30}ms` }}
        >
          <StatusIcon status={tool.status} />
          <code className="font-mono text-fg">{tool.name}</code>
          {tool.note && <span className="min-w-0 truncate">{tool.note}</span>}
        </div>
      ))}
    </div>
  )
}
