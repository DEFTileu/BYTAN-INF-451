import { Link } from 'react-router-dom'

import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'
import { LOGIN_PATH } from '@/routes/paths'

export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2'

/** The page's one call to action. `onDark` keeps the focus ring visible on the brand background. */
export function StartLink({ compact, onDark }: { compact?: boolean; onDark?: boolean }) {
  return (
    <Link
      to={LOGIN_PATH}
      className={cn(
        'press inline-flex items-center gap-2 font-medium text-white',
        compact ? 'h-10 rounded-full px-4 text-[15px]' : 'h-[52px] rounded-full px-7',
        FOCUS,
        // The brand background is the same in both themes, so the button on it is too.
        onDark
          ? 'bg-intro-mark shadow-[0_0_40px_-8px_var(--color-intro-glow)] hover:bg-intro-glow focus-visible:outline-intro-check'
          : 'bg-accent hover:bg-accent-hover focus-visible:outline-accent',
      )}
    >
      Start planning
      {!compact && <Icon name="arrow" size={18} />}
    </Link>
  )
}
