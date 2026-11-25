import type { CSSProperties, ReactNode } from 'react'

import type { Meeting } from '@/api/types'
import { cn } from '@/lib/cn'

import { meetingLabel, type MeetingPick } from './layout'

/** The box of one meeting on a grid: a plain group, or a button when the caller can pick it. */
export function MeetingBox({
  meeting,
  pick,
  note,
  className,
  style,
  children,
}: {
  meeting: Meeting
  pick?: MeetingPick
  /** Said after the meeting's name, e.g. that it is only a preview. */
  note?: string
  className: string
  style: CSSProperties
  children: ReactNode
}) {
  const label = note ? `${meetingLabel(meeting)}, ${note}` : meetingLabel(meeting)
  if (!pick?.canPick(meeting)) {
    return (
      <div role="group" aria-label={label} className={className} style={style}>
        {children}
      </div>
    )
  }
  const selected = pick.selected === meeting.section_id
  return (
    <button
      type="button"
      aria-label={meetingLabel(meeting)}
      aria-pressed={selected}
      onClick={() => pick.onPick(meeting)}
      className={cn(
        className,
        'cursor-pointer text-left hover:brightness-95',
        selected && 'ring-2 ring-accent',
      )}
      style={style}
    >
      {children}
    </button>
  )
}
