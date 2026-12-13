import { cn } from '@/lib/cn'

// BYTAN's own set: 24 grid, 1.6 stroke, soft-square corners. `seed` is the 3px dot taken from the
// end of the logo's check; it pops in after the stroke and nudges toward the action on hover
// (index.css, "icons").
const ICONS = {
  newChat: [
    'M13 4H7.5A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5V11M12 9v6M9 12h6',
    'M19.5 4.5h0',
  ],
  search: [
    'M10 4.5h.5a5 5 0 0 1 5 5v.5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5v-.5a5 5 0 0 1 5-5zM15 15l4.5 4.5',
    'M8.6 8.4h0',
  ],
  tune: ['M4 7h9M17 7h3M4 12h3M11 12h9M4 17h12M15 5v4M9 10v4', 'M20 17h0'],
  check: ['M3.5 12.5c1-1.2 1.9-1.2 2.9 0L10 17 20.5 6.5', ''],
  spin: ['M12 4a8 8 0 1 0 8 8', 'M20 12h0'],
  wait: ['M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14z', ''],
  lock: [
    'M8 10.5V8a4 4 0 0 1 8 0v2.5M7 10.5h10a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2z',
    'M12 15.3h0',
  ],
  arrow: ['M8.5 12H19M14.5 7.5 19 12l-4.5 4.5', 'M4.8 12h0'],
  alert: [
    'M8.5 4h7A4.5 4.5 0 0 1 20 8.5v7a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5v-7A4.5 4.5 0 0 1 8.5 4zM12 8v4.5',
    'M12 16h0',
  ],
  retry: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4', 'M12 12h0'],
  send: ['M12 17.5V5.5M7 10.5l5-5 5 5', 'M12 20.5h0'],
  calendar: [
    'M7 5h10a2.5 2.5 0 0 1 2.5 2.5v10A2.5 2.5 0 0 1 17 20H7a2.5 2.5 0 0 1-2.5-2.5v-10A2.5 2.5 0 0 1 7 5zM4.5 10h15M9 3v4M15 3v4',
    'M15.5 15.5h0',
  ],
  doc: [
    'M7 3.5h6.5l5 5V18a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5zM13.5 3.5v5h5M8.5 13h7M8.5 16.5h4',
    '',
  ],
  signOut: ['M10 4.5H7A2.5 2.5 0 0 0 4.5 7v10A2.5 2.5 0 0 0 7 19.5h3M14 8l4 4-4 4M18 12H9.5', ''],
  close: ['M7 7l10 10M17 7 7 17', ''],
  menu: ['M4 7h16M4 12h11M4 17h6', 'M19.5 17h0'],
  chevron: ['M9.5 6l6 6-6 6', ''],
  back: ['M14.5 6l-6 6 6 6', 'M19 12h0'],
  panelClose: [
    'M7 4.5h10A2.5 2.5 0 0 1 19.5 7v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5zM9.5 4.5v15M15.5 10l-2 2 2 2',
    'M7 8h0',
  ],
  panelOpen: [
    'M7 4.5h10A2.5 2.5 0 0 1 19.5 7v10a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 17V7A2.5 2.5 0 0 1 7 4.5zM9.5 4.5v15M13.5 10l2 2-2 2',
    'M7 8h0',
  ],
  chats: [
    'M7.5 4.5h9A2.5 2.5 0 0 1 19 7v6.5a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 3.5V16A2.5 2.5 0 0 1 5 13.5V7a2.5 2.5 0 0 1 2.5-2.5z',
    'M15.5 10.2h0',
  ],
  help: [
    'M12 4.5a7.5 7.5 0 1 1 0 15a7.5 7.5 0 1 1 0-15zM9.7 9.8a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .8-1 1.4v.4',
    'M12 16.6h0',
  ],
  cap: ['M3 9.5 12 5l9 4.5-9 4.5zM7 11.5V16c3 2.2 7 2.2 10 0v-4.5', 'M21 14.5h0'],
} as const

export type IconName = keyof typeof ICONS
export const ICON_NAMES = Object.keys(ICONS) as IconName[]

export function Icon({
  name,
  size = 16,
  className,
  label,
}: {
  name: IconName
  size?: number
  className?: string
  /** Gives the icon its own accessible name. Leave out when the control already has one. */
  label?: string
}) {
  const [d, dot] = ICONS[name]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('ic', `ic-${name}`, name === 'spin' && 'anim-spin', 'shrink-0', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path className="st" d={d} pathLength={name === 'check' ? 1 : undefined} />
      {dot && <path className="seed" d={dot} strokeWidth={3} />}
    </svg>
  )
}
