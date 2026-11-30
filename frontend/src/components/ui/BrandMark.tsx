import { cn } from '@/lib/cn'

/**
 * The BYTAN logo mark — the loop that resolves into a check, without the wordmark.
 *
 * It renders the official artwork from `public/brand/bytan-mark.svg` rather than re-declaring its
 * paths and its two brand inks here. That keeps one drawing instead of two that must be kept
 * identical by hand, and keeps the brand hex values in the asset where they belong — a colour
 * literal in a component is a review finding (docs/design-system.md). The mark is not tinted per
 * theme: a logo keeps its own colours, and it reads on the light surface, on `--color-brand-panel`
 * and in dark mode unchanged.
 *
 * Decorative by default. Every current placement sits beside the "BYTAN" wordmark or inside a
 * control that already carries an accessible name, so alt text here would only duplicate it. Pass
 * `label` where the mark has to name the product on its own.
 *
 * Size it by height and let the width follow — `h-5` by default, `className="h-6"` to grow it. The
 * intrinsic `width`/`height` hand the browser the aspect ratio before the file arrives, so the mark
 * reserves its box and nothing beside it reflows.
 *
 * `data-bi="tMark"` marks the one the boot intro's mark lands on (features/boot-intro). It also
 * publishes the asset's viewBox, because the intro draws the same artwork in a tighter one and has
 * to line up the drawing, not the two boxes.
 */
export function BrandMark({
  className,
  label,
  'data-bi': introTarget,
}: {
  className?: string
  label?: string
  'data-bi'?: 'tMark'
}) {
  return (
    <img
      src="/brand/bytan-mark.svg"
      alt={label ?? ''}
      width={544}
      height={232}
      data-bi={introTarget}
      data-bi-viewbox={introTarget ? '240 395 544 232' : undefined}
      className={cn('h-5 w-auto shrink-0', className)}
    />
  )
}

/**
 * The "BYTAN" wordmark beside the mark, drawn exactly as the boot intro draws its own
 * (`.boot-intro-word` in BootIntro.css). The intro lands that word on this one and swaps them, so
 * any difference in weight, tracking or line height shows as a snap. Size it with a `text-*` class.
 */
export function BrandWord({ className }: { className?: string }) {
  return (
    <span
      data-bi="tWord"
      // The size class comes first: after `leading-none`, tailwind-merge would drop the line height.
      className={cn(
        className,
        "font-display leading-none font-normal tracking-[0.14em] [font-variation-settings:'opsz'_18]",
      )}
    >
      BYTAN
    </span>
  )
}
