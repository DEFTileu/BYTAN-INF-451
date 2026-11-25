import type { CSSProperties } from 'react'

import type { SectionKind } from '@/api/types'
import { toneVars, type Tone } from '@/lib/tone'

import type { PreviewMark } from './layout'

/**
 * Kind is told apart by shape as well as colour: a lecture is filled, a practice is outlined, a
 * lab is striped. A clash takes the danger colours whatever the kind.
 */
export function kindStyle(
  kind: SectionKind,
  tone: Tone,
  clash: boolean,
): { className: string; style: CSSProperties } {
  if (clash)
    return { className: 'border-[1.5px] border-danger bg-danger-bg text-danger-ink', style: {} }
  const t = toneVars(tone)
  switch (kind) {
    case 'lecture':
      return {
        className: 'border-l-[3px]',
        style: { backgroundColor: t.fill, borderLeftColor: t.stripe, color: t.ink },
      }
    case 'practice':
      return {
        className: 'border-[1.5px] border-l-[3px] bg-surface',
        style: { borderColor: t.stripe, color: t.ink },
      }
    case 'lab':
      return {
        className: 'border-l-[3px] bg-surface',
        style: {
          backgroundImage: `repeating-linear-gradient(135deg, ${t.fill} 0 6px, var(--color-surface) 6px 9px)`,
          borderLeftColor: t.stripe,
          color: t.ink,
        },
      }
  }
}

/** The 10-minute break as a 4px-wide tick on the right edge of a block that spans periods. */
export const BREAK_TICK =
  'repeating-linear-gradient(transparent 0 40px, color-mix(in srgb, var(--color-fg) 25%, transparent) 40px 46px)'

/** A previewed block is told apart by outline, ring or fade, and by the tag it prints, not by colour. */
export const MARK_CLASS: Record<PreviewMark, string> = {
  ghost: 'outline-2 -outline-offset-2 outline-dashed outline-accent',
  moved: 'ring-2 ring-accent',
  gone: 'line-through opacity-40',
}
