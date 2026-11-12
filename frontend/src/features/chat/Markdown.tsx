import type { ReactNode } from 'react'

/**
 * The small Markdown subset the assistant writes: paragraphs, **bold**, *italic*, `code`, "-" and
 * "1." lists, "#" headings and ``` blocks. Builds elements, never HTML, so model text cannot inject
 * markup. An unclosed marker mid-stream shows as plain text until its closing half arrives.
 */
export function Markdown({ text }: { text: string }) {
  return <>{blocks(text)}</>
}

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)/g

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
      return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
      return (
        <code key={i} className="rounded bg-bg px-1 py-0.5 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      )
    if (/^([*_]).+\1$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>
    return part
  })
}

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'h'; text: string }
  | { kind: 'code'; lines: string[] }

function parse(text: string): Block[] {
  const out: Block[] = []
  let code: { kind: 'code'; lines: string[] } | null = null
  for (const line of text.split('\n')) {
    if (line.trimStart().startsWith('```')) {
      if (code) code = null
      else out.push((code = { kind: 'code', lines: [] }))
      continue
    }
    if (code) {
      code.lines.push(line)
      continue
    }
    const last = out[out.length - 1]
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    const heading = /^\s*#{1,4}\s+(.*)$/.exec(line)
    if (!line.trim()) out.push({ kind: 'p', lines: [] })
    else if (heading) out.push({ kind: 'h', text: heading[1] ?? '' })
    else if (bullet) {
      if (last?.kind === 'ul') last.items.push(bullet[1] ?? '')
      else out.push({ kind: 'ul', items: [bullet[1] ?? ''] })
    } else if (numbered) {
      if (last?.kind === 'ol') last.items.push(numbered[1] ?? '')
      else out.push({ kind: 'ol', items: [numbered[1] ?? ''] })
    } else if (last?.kind === 'p') last.lines.push(line)
    else out.push({ kind: 'p', lines: [line] })
  }
  return out.filter((b) => b.kind !== 'p' || b.lines.length > 0)
}

function blocks(text: string): ReactNode[] {
  return parse(text).map((b, i) => {
    switch (b.kind) {
      case 'h':
        return (
          <p key={i} className="font-semibold">
            {inline(b.text)}
          </p>
        )
      case 'ul':
      case 'ol': {
        const List = b.kind
        return (
          <List key={i} className={b.kind === 'ul' ? 'list-disc pl-5' : 'list-decimal pl-5'}>
            {b.items.map((item, j) => (
              <li key={j} className="pl-1">
                {inline(item)}
              </li>
            ))}
          </List>
        )
      }
      case 'code':
        return (
          <pre key={i} className="overflow-x-auto rounded-lg bg-bg p-3 font-mono text-[13px]">
            {b.lines.join('\n')}
          </pre>
        )
      default:
        return (
          <p key={i}>
            {b.lines.map((line, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {inline(line)}
              </span>
            ))}
          </p>
        )
    }
  })
}
