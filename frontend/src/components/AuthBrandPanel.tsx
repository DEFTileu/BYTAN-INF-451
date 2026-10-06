import { Check } from 'lucide-react'
import { Link } from 'react-router-dom'

import { BrandMark } from '@/components/ui/BrandMark'

/**
 * The brand half of the signed-out split shell (`AuthLayout`).
 *
 * A *public* surface (docs/design-system.md, "Two surfaces"), so brand expression outranks density
 * here in a way it never does behind auth. Everything it says is a claim the product actually makes
 * (CLAUDE.md §1); none of it is marketing filler nobody on the team could defend.
 *
 * The public-surface floor still applies: tokens rather than literals, the accessibility floor, and
 * a form that is typeable no matter what is still animating beside it — the boot intro on a fresh
 * load is the one recorded exception (docs/design-system.md).
 *
 * Below `lg` it collapses to a compact header band: the proof points and the trust line are the
 * first things to go, because on a 360px screen they would push the form under the fold.
 */

/** The product promise, in the same order the app delivers it. Not per-page — only the headline is. */
const PROOF_POINTS = [
  'Every locked course names the prerequisite you are missing.',
  'Timetable conflicts surface before you commit, not after.',
  'Every recommendation arrives with the reasons behind it.',
]

export function AuthBrandPanel({ headline }: { headline: string }) {
  return (
    <aside
      className={
        // `grain` needs a positioned, non-scrolling parent — see index.css.
        'grain relative isolate overflow-hidden bg-[var(--color-brand-panel)] ' +
        'px-6 py-10 text-[var(--color-brand-panel-fg)] sm:px-10 lg:flex lg:flex-col lg:justify-between lg:px-14 lg:py-14'
      }
    >
      {/* Atmosphere, not decoration: one soft glow anchored to the wordmark corner so the panel has
          a light source. 65%/55% at 15%/0% keeps it off the headline's contrast. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 animate-drift bg-[radial-gradient(65%_55%_at_15%_0%,var(--color-brand-glow),transparent_70%)] opacity-25"
      />

      <Link
        to="/"
        className="inline-flex w-fit items-center gap-3 text-[var(--color-brand-panel-fg)] animate-rise"
      >
        <BrandMark data-bi="tMark" />
        <span data-bi="tWord" className="brand-wordmark">
          BYTAN
        </span>
      </Link>

      {/* The boot intro's regions (`data-bi-layer`) are wrappers, never the `animate-rise` elements
          themselves: a CSS animation outranks the inline styles the intro drives them with. */}
      <div className="mt-10 lg:mt-0" data-bi-layer="1" data-bi-dy="8">
        <p
          // 0.6875rem (11px): one step below the type scale's smallest token, reserved for this
          // all-caps eyebrow label where the wide letter-tracking needs the extra density.
          className="inline-flex items-center rounded-full border border-[var(--color-brand-panel-line)] px-3 py-1 text-[0.6875rem] font-medium tracking-[0.18em] uppercase text-[var(--color-brand-panel-muted)] animate-rise [animation-delay:80ms]"
        >
          INF 451 · SDU · Fall 2026
        </p>

        {/* Not an `<h1>`: the form column owns the page heading, and two `<h1>`s would break the
            heading outline the accessibility floor requires. */}
        <p className="font-display mt-5 max-w-[16ch] text-4xl leading-[1.05] font-normal tracking-[-0.02em] text-balance animate-rise [animation-delay:140ms] lg:text-5xl">
          {headline}
        </p>

        <ul className="mt-8 hidden max-w-sm space-y-4 lg:block">
          {PROOF_POINTS.map((point, index) => (
            <li
              key={point}
              className="flex gap-3 text-sm leading-relaxed text-[var(--color-brand-panel-muted)] animate-rise"
              // Staggered 70ms apart, continuing the delay ladder started by the eyebrow above.
              style={{ animationDelay: `${220 + index * 70}ms` }}
            >
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-[var(--color-brand-panel-line)]">
                <Check className="size-3" strokeWidth={2} aria-hidden="true" />
              </span>
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-10 hidden lg:block" data-bi-layer="3" data-bi-dy="6">
        <p className="max-w-sm border-t border-[var(--color-brand-panel-line)] pt-6 text-sm leading-relaxed text-[var(--color-brand-panel-muted)] animate-rise [animation-delay:440ms]">
          BYTAN never submits a registration to the SDU portal. It does the checking; the last click
          is always yours.
        </p>
      </div>
    </aside>
  )
}
