import type { AssistantChatResponse } from '@/api/generated'
import { Badge } from '@/components/ui/Badge'
import { assistantToolsCopy } from './assistantToolsCopy'

export function AssistantToolActivity({
  tools,
  language,
}: {
  tools: AssistantChatResponse['tools_called']
  language: string
}) {
  if (!tools?.length) return null
  const copy = assistantToolsCopy(language)
  return (
    <div className="space-y-1 border-t border-[var(--color-border)] pt-2">
      <p className="text-xs text-[var(--color-fg-muted)]">{copy.used}</p>
      <ul aria-label={copy.used} className="flex flex-wrap gap-1">
        {[...new Set(tools)].map((tool) => (
          <li key={tool} className="min-w-0 max-w-full">
            <Badge className="max-w-full">
              <span className="min-w-0 break-words">
                {copy.activity[tool] ?? `${copy.unknown}: ${tool.replaceAll('_', ' ')}`}
              </span>
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  )
}
