import { Icon } from '@/components/icons/Icon'
import type { Me } from '@/api/types'

function initialsOf(me: Pick<Me, 'first_name' | 'last_name' | 'email'>): string {
  const initials = `${me.first_name.charAt(0)}${me.last_name.charAt(0)}`
  return (initials || me.email.charAt(0)).toUpperCase()
}

function displayName(me: Me): string {
  if (!me.first_name && !me.last_name) return me.email.split('@')[0] ?? me.email
  return `${me.first_name} ${me.last_name ? `${me.last_name.charAt(0)}.` : ''}`.trim()
}

export function ProfileChip({ me, onOpen }: { me: Me | null | undefined; onOpen: () => void }) {
  const name = me ? displayName(me) : ''
  const meta = me ? [me.program, me.year ? `year ${me.year}` : ''].filter(Boolean).join(' · ') : ''
  return (
    <button
      data-tour="profile"
      type="button"
      onClick={onOpen}
      className="press flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left hover:border-accent-soft"
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white"
      >
        {me ? initialsOf(me) : ''}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px] font-medium">{name}</span>
        <span className="truncate text-xs text-fg-muted">{meta}</span>
      </span>
      <Icon name="tune" size={16} className="text-fg-subtle" />
    </button>
  )
}

export function AvatarButton({ me, onOpen }: { me: Me | null | undefined; onOpen: () => void }) {
  return (
    <button
      data-tour="profile"
      type="button"
      onClick={onOpen}
      aria-label="Profile and settings"
      title="Profile and settings"
      className="press mt-auto flex h-11 w-11 items-center justify-center rounded-full"
    >
      <span
        aria-hidden="true"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white"
      >
        {me ? initialsOf(me) : ''}
      </span>
    </button>
  )
}
