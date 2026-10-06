import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BootIntroOverlay } from '@/features/boot-intro/BootIntroOverlay'
import { runBootIntro } from '@/features/boot-intro/engine'

type Geometry = Pick<SVGGeometryElement, 'getTotalLength' | 'getPointAtLength'>
const geometry = SVGElement.prototype as unknown as Partial<Geometry>

/**
 * jsdom lays nothing out, so every element is given one on-screen box. That is enough for the
 * engine to see a visible lockup and take the flight path rather than the fade.
 */
function mount() {
  const view = render(
    <>
      <header data-bi-layer="0" data-bi-dy="-6">
        <img data-bi="tMark" data-bi-viewbox="240 395 544 232" alt="" />
        <span data-bi="tWord">BYTAN</span>
      </header>
      <aside data-bi-layer="1" data-bi-dx="-10">
        History
      </aside>
      <BootIntroOverlay />
    </>,
  )
  const find = (selector: string) => {
    const el = view.container.querySelector<HTMLElement>(selector)
    if (!el) throw new Error(`${selector} is not in the test markup`)
    return el
  }
  return {
    overlay: find('[data-bi="overlay"]'),
    mark: find('header [data-bi="tMark"]'),
    word: find('[data-bi="tWord"]'),
    rail: find('aside'),
    holdsLockup: find('header'),
  }
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ],
  })
  geometry.getTotalLength = () => 100
  geometry.getPointAtLength = () => ({ x: 0, y: 0 }) as DOMPoint
  const box = new DOMRect(10, 10, 100, 40)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(box)
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([box] as unknown as DOMRectList)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete geometry.getTotalLength
  delete geometry.getPointAtLength
})

describe('the handoff into the header lockup', () => {
  it('hides the real lockup and the regions while the copies fly, then hands them back untouched', async () => {
    const { overlay, mark, word, rail, holdsLockup } = mount()
    const onDone = vi.fn()
    runBootIntro(overlay, { mode: 'fast', onDone })

    await vi.advanceTimersByTimeAsync(360)
    expect(overlay.style.pointerEvents).toBe('none')
    expect(mark.style.opacity).toBe('0')
    expect(word.style.opacity).toBe('0')
    expect(rail.style.opacity).toBe('0')
    expect(rail.style.transform).toBe('translate(-10px,0px)')
    // A region that contains the lockup is left alone: staggering it would move the flight's target.
    expect(holdsLockup.style.opacity).toBe('')

    await vi.advanceTimersByTimeAsync(900)
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(overlay.style.display).toBe('none')
    for (const el of [mark, word, rail]) {
      expect(el.style.opacity).toBe('')
      expect(el.style.transform).toBe('')
      expect(el.style.transition).toBe('')
    }
  })

  it('lands the mark on the artwork inside the target, not on the target box', async () => {
    const { overlay, mark } = mount()
    const introMark = overlay.querySelector<HTMLElement>('[data-bi="mark"]')
    // The asset's viewBox is 544 wide with the artwork inset by (8, 10); the intro mark is the
    // 525-wide artwork alone. At a tenth of a pixel per unit the artwork sits at (20.8, 11) and is
    // 52.5 wide, so a 400-wide intro mark has to shrink to 52.5 / 400.
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      if (this === introMark) return new DOMRect(500, 300, 400, 160)
      if (this === mark) return new DOMRect(20, 10, 54.4, 23.2)
      return new DOMRect(10, 10, 100, 40)
    })
    runBootIntro(overlay, { mode: 'fast' })

    await vi.advanceTimersByTimeAsync(1300)

    const [x, y, scale] = (introMark?.style.transform.match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
    expect(x).toBeCloseTo(20.8 - 500, 3)
    expect(y).toBeCloseTo(11 - 300, 3)
    expect(scale).toBeCloseTo(52.5 / 400, 5)
  })

  it('gives the page back at once when it is stopped mid-flight', async () => {
    const { overlay, mark, rail } = mount()
    const onDone = vi.fn()
    const intro = runBootIntro(overlay, { mode: 'fast', onDone })

    await vi.advanceTimersByTimeAsync(360)
    intro.stop()

    expect(mark.style.opacity).toBe('')
    expect(rail.style.opacity).toBe('')
    expect(onDone).not.toHaveBeenCalled()
  })

  it('touches nothing under reduced motion: the overlay only fades', async () => {
    const { overlay, mark, rail } = mount()
    const onDone = vi.fn()
    runBootIntro(overlay, { mode: 'reduced', onDone })

    await vi.advanceTimersByTimeAsync(250)
    expect(mark.style.opacity).toBe('')
    expect(rail.style.opacity).toBe('')

    await vi.advanceTimersByTimeAsync(300)
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})
