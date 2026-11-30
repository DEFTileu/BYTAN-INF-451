import { BrandMark } from '@/components/ui/BrandMark'
import { cn } from '@/lib/cn'

import { FOCUS, StartLink } from './StartLink'
import { useCrossing } from './useCrossing'

const LINKS = [
  { id: 'how', label: 'How it works' },
  { id: 'try', label: 'Try it' },
  { id: 'faq', label: 'FAQ' },
]

/** A floating bar that marks the section the visitor is reading. */
export function Nav() {
  // The hero is watched too, so that no link stays marked once the visitor is back at the top.
  const current = useCrossing(
    `[data-step="0"],${LINKS.map((link) => `#${link.id}`).join(',')}`,
    35,
  )?.id

  return (
    <header className="pointer-events-none fixed inset-x-0 top-3 z-20 flex justify-center px-3">
      <div className="pointer-events-auto flex w-full items-center justify-between gap-2 rounded-full border border-intro-line/15 bg-brand p-1.5 pl-4 text-intro-fg shadow-[0_8px_32px_color-mix(in_srgb,var(--color-brand)_60%,transparent)] sm:w-auto sm:gap-6">
        <a
          href="#top"
          className={cn(
            'flex items-center gap-2.5 rounded-full no-underline focus-visible:outline-intro-check',
            FOCUS,
          )}
        >
          <BrandMark data-bi="tMark" className="h-[22px]" />
          {/* Drawn exactly as the boot intro draws its wordmark (BootIntro.css), which lands here:
              any difference shows as a snap when the two are swapped. */}
          <span
            data-bi="tWord"
            className="font-display text-xl leading-none font-normal tracking-[0.14em] [font-variation-settings:'opsz'_18]"
          >
            BYTAN
          </span>
        </a>
        <nav aria-label="Main" className="hidden items-center gap-1 text-sm sm:flex">
          {LINKS.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              aria-current={current === link.id ? 'location' : undefined}
              className={cn(
                'rounded-full px-3.5 py-2 text-intro-line transition-colors duration-200 hover:text-intro-fg focus-visible:outline-intro-check aria-[current]:bg-intro-fg/10 aria-[current]:text-intro-fg',
                FOCUS,
              )}
            >
              {link.label}
            </a>
          ))}
        </nav>
        <StartLink compact onDark />
      </div>
    </header>
  )
}
