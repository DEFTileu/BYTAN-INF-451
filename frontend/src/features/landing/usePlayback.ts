import { useEffect, useState } from 'react'

import { TICK_MS } from './storySteps'

/**
 * Plays the story towards `target`, the step the visitor has scrolled to. Steps play one after
 * another, so scrolling fast never skips one: the playback speeds up to catch up instead. Scrolling
 * back jumps straight to the earlier step, already finished. `ends[n]` is the last tick of step n;
 * `instant` skips the typing for visitors who asked for less motion.
 */
export function usePlayback(target: number, ends: number[], instant: boolean) {
  const [at, setAt] = useState({ step: 0, tick: 0 })

  useEffect(() => {
    if (target < at.step) {
      setAt({ step: target, tick: ends[target] ?? 0 })
      return
    }
    if (at.tick >= (ends[at.step] ?? 0)) {
      if (target > at.step) {
        setAt({ step: at.step + 1, tick: instant ? (ends[at.step + 1] ?? 0) : 0 })
      }
      return
    }
    const behind = target - at.step
    const id = window.setTimeout(
      () => setAt((now) => ({ ...now, tick: now.tick + 1 + 3 * behind })),
      TICK_MS,
    )
    return () => window.clearTimeout(id)
  }, [target, at, ends, instant])

  return at
}
