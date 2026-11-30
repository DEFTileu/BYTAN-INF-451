import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TICK_MS } from './storySteps'
import { usePlayback } from './usePlayback'

const ENDS = [0, 5, 5, 5]

function play(instant: boolean) {
  return renderHook(({ target }) => usePlayback(target, ENDS, instant), {
    initialProps: { target: 0 },
  })
}

describe('usePlayback', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('plays every step in order when the visitor jumps ahead, then jumps back finished', () => {
    const { result, rerender } = play(false)
    rerender({ target: 3 })

    const seen: number[] = []
    for (let i = 0; i < 200 && !(result.current.step === 3 && result.current.tick >= 5); i++) {
      // Read before the tick: a step far behind the target can finish within one.
      if (seen.at(-1) !== result.current.step) seen.push(result.current.step)
      act(() => {
        vi.advanceTimersByTime(TICK_MS)
      })
    }
    expect(seen).toEqual([1, 2, 3])
    expect(result.current.step).toBe(3)

    rerender({ target: 1 })
    expect(result.current).toEqual({ step: 1, tick: 5 })
  })

  it('shows a step finished at once when motion is reduced', () => {
    const { result, rerender } = play(true)
    rerender({ target: 1 })
    expect(result.current).toEqual({ step: 1, tick: 5 })
  })
})
