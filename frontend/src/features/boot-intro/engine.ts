/**
 * BYTAN boot intro — the motion engine, ported from the design's `boot-intro.js`.
 *
 * One requestAnimationFrame loop drives the elements marked `data-bi="…"` inside the overlay with
 * transform and opacity. The timeline and the easings below are the design; change them there
 * first.
 */

export type BootIntroMode = 'full' | 'fast' | 'reduced'

export interface BootIntroOptions {
  mode?: BootIntroMode
  /** Settles when the app underneath is ready to be revealed. A rejection counts as settled. */
  ready?: PromiseLike<unknown>
  onDone?: () => void
}

export interface BootIntroControl {
  /** Halt without finishing: the page is handed back as it is, `onDone` is not called. */
  stop: () => void
}

type Styled = HTMLElement | SVGElement
type Ease = (t: number) => number

const bez =
  (x1: number, y1: number, x2: number, y2: number): Ease =>
  (t) => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    const cx = 3 * x1
    const bx = 3 * (x2 - x1) - cx
    const ax = 1 - cx - bx
    const cy = 3 * y1
    const by = 3 * (y2 - y1) - cy
    const ay = 1 - cy - by
    let x = t
    for (let i = 0; i < 8; i++) {
      const f = ((ax * x + bx) * x + cx) * x - t
      if (Math.abs(f) < 1e-5) break
      x -= f / ((3 * ax * x + 2 * bx) * x + cx || 1e-6)
    }
    return ((ay * x + by) * x + cy) * x
  }

export const EASE = {
  draw: bez(0.62, 0.02, 0.22, 1),
  out: bez(0.22, 1, 0.36, 1),
  inOut: bez(0.65, 0, 0.35, 1),
  // = --ease-fluid in index.css
  fluid: bez(0.32, 0.72, 0, 1),
}

export const TIMELINE = {
  glow: [100, 600],
  draw: [150, 800],
  armL: [700, 800],
  armR: [800, 900],
  pop: [880, 980, 1180],
  cyan: [900, 1250],
  ring: [900, 1200],
  pulse: [950, 1170],
  word: [1000, 1420],
  net: [
    [350, 700],
    [520, 760],
    [450, 850],
  ],
  cells: [
    [420, 760],
    [560, 900],
  ],
  netOut: [950, 1400],
  handoff: { full: 1450, fast: 300, reduced: 160 },
  fly: { full: 560, fast: 480 },
  fade: [220, 240],
  layerDelay: 70,
  stagger: 50,
  layerDur: 460,
  idleEvery: 3200,
} as const

/**
 * How much slower than the prototype the first-visit (`full`) intro plays: every full-mode time —
 * the draw, the handoff at 1450 → 2175ms, the 560 → 840ms flight, the stagger — is the design's
 * multiplied by this. `fast` and `reduced` play at the design's own pace, and so does the idle
 * hold (the breathing glow and the travelling highlight).
 */
export const FULL_SCALE = 1.5

/**
 * Not in the design: the two limits that keep the overlay from ever staying over the app. After
 * `maxWait` the app counts as ready whatever `ready` says; `grace` later the intro is ended even
 * if no frame has run since.
 */
const SAFETY = { maxWait: 8000, grace: 1500 } as const

const PULSE_DASH = 110

const seg = (t: number, a: number, b: number) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a))
const lerp = (a: number, b: number, p: number) => a + (b - a) * p

export function pickMode(key = 'bytan.intro.v2'): BootIntroMode {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'reduced'
  } catch {
    // No media queries here: treat it as no preference.
  }
  try {
    if (window.sessionStorage.getItem(key)) return 'fast'
    window.sessionStorage.setItem(key, '1')
  } catch {
    // Storage is blocked (Safari private mode throws): every load plays the full intro.
  }
  return 'full'
}

function isStyled(el: Element | null): el is Styled {
  return el instanceof HTMLElement || el instanceof SVGElement
}

function part(root: ParentNode, key: string): Styled {
  const el = root.querySelector(`[data-bi="${key}"]`)
  if (!isStyled(el)) throw new Error(`boot intro: [data-bi="${key}"] is missing`)
  return el
}

function stroke(root: ParentNode, key: string): SVGGeometryElement {
  const el = part(root, key)
  if (!('getTotalLength' in el) || typeof el.getTotalLength !== 'function') {
    throw new Error(`boot intro: [data-bi="${key}"] cannot be measured`)
  }
  return el as SVGGeometryElement
}

function styledAll(root: ParentNode, selector: string): Styled[] {
  return Array.from(root.querySelectorAll(selector)).filter(isStyled)
}

interface ViewBox {
  x: number
  y: number
  w: number
  h: number
}

function viewBoxOf(value: string | null | undefined): ViewBox | null {
  const [x, y, w, h, ...rest] = (value ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (x === undefined || y === undefined || w === undefined || h === undefined) return null
  if (rest.length > 0 || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null
  return { x, y, w, h }
}

/** On screen and not faded out by its own styles — the lockup a student would actually see. */
function isShown(el: Styled): boolean {
  const r = el.getBoundingClientRect()
  if (r.width <= 0 || r.height <= 0) return false
  if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) {
    return false
  }
  const style = window.getComputedStyle(el)
  return style.visibility !== 'hidden' && style.opacity !== '0'
}

interface Layer {
  el: Styled
  slot: number
  dx: number
  dy: number
}

interface Flight {
  mark: Styled
  word: Styled | null
  layers: Layer[]
  slots: number
  markFrom: DOMRect
  wordFrom: DOMRect
  wordColor: [from: string, to: string] | null
  /** Font size, weight and letter spacing (em) of the intro's word, then of the lockup's. */
  wordType: { from: Typeset; to: Typeset } | null
}

interface Typeset {
  size: number
  weight: number
  spacing: number
}

function typesetOf(el: Styled): Typeset {
  const cs = window.getComputedStyle(el)
  const size = parseFloat(cs.fontSize) || 1
  return {
    size,
    weight: Number(cs.fontWeight) || 400,
    spacing: (parseFloat(cs.letterSpacing) || 0) / size,
  }
}

export function runBootIntro(overlay: HTMLElement, opts: BootIntroOptions = {}): BootIntroControl {
  const mode = opts.mode ?? 'full'
  const reduced = mode === 'reduced'

  let stopped = false
  let ended = false
  let raf = 0
  let waitTimer = 0
  let graceTimer = 0
  let flight: Flight | null = null

  const st = (el: Styled, k: 'opacity' | 'transform' | 'filter', v: string | number) => {
    el.style[k] = String(v)
  }

  function release() {
    if (!flight) return
    for (const el of [flight.mark, flight.word, ...flight.layers.map((layer) => layer.el)]) {
      if (!el) continue
      // Cleared, not set to 1 / none: these are the app's own elements and several carry their own
      // opacity and transform rules (the collapsed rail's mark cross-fades on hover).
      el.style.opacity = ''
      el.style.transform = ''
      el.style.transition = ''
    }
    flight = null
  }

  function halt() {
    stopped = true
    cancelAnimationFrame(raf)
    window.clearTimeout(waitTimer)
    window.clearTimeout(graceTimer)
    document.removeEventListener('visibilitychange', endSoon)
    release()
  }

  function finish() {
    halt()
    overlay.style.display = 'none'
    if (ended) return
    ended = true
    opts.onDone?.()
  }

  function endSoon() {
    document.removeEventListener('visibilitychange', endSoon)
    // A hidden tab runs no frames. Ending it there would spend the intro unseen, so wait for the
    // tab to come back and give the handoff its time then.
    if (document.visibilityState === 'hidden') {
      document.addEventListener('visibilitychange', endSoon)
      return
    }
    graceTimer = window.setTimeout(finish, SAFETY.grace)
  }

  try {
    const $ = {
      bg: part(overlay, 'bg'),
      grid: part(overlay, 'grid'),
      glow: part(overlay, 'glow'),
      net: part(overlay, 'net'),
      mark: part(overlay, 'mark'),
      markIn: part(overlay, 'markIn'),
      word: part(overlay, 'word'),
      draw: stroke(overlay, 'draw'),
      armL: stroke(overlay, 'armL'),
      armR: stroke(overlay, 'armR'),
      pulse: stroke(overlay, 'pulse'),
      pulseG: part(overlay, 'pulseG'),
      purpleG: part(overlay, 'purpleG'),
      checkG: part(overlay, 'checkG'),
      tip: part(overlay, 'tip'),
      tip2: part(overlay, 'tip2'),
      cyan: part(overlay, 'cyan'),
      ring: part(overlay, 'ring'),
    }
    const nets = styledAll(overlay, '[data-bi-net]').map((el) => {
      const len = 'getTotalLength' in el ? (el as SVGGeometryElement).getTotalLength() : 0
      return { el, len, p: 0 }
    })
    const nodes = styledAll(overlay, '[data-bi-node]').map((el) => {
      const [net, threshold] = (el.dataset.biNode ?? '').split(' ').map(Number)
      return { el, net: net || 0, threshold: threshold || 0, result: el.dataset.biResult != null }
    })
    const cells = styledAll(overlay, '[data-bi-cell]')
    const markViewBox = viewBoxOf($.mark.querySelector('svg')?.getAttribute('viewBox'))
    const L = {
      draw: $.draw.getTotalLength(),
      armL: $.armL.getTotalLength(),
      armR: $.armR.getTotalLength(),
      pulse: $.pulse.getTotalLength(),
    }

    const masked = new Map<Styled, string | null>()
    const mask = (el: Styled, id: string | null) => {
      const want = id ? `url(#${id})` : null
      if (masked.get(el) === want) return
      if (want) el.setAttribute('mask', want)
      else el.removeAttribute('mask')
      masked.set(el, want)
    }

    // reset
    overlay.style.display = 'block'
    overlay.style.opacity = '1'
    overlay.style.pointerEvents = 'auto'
    st($.bg, 'opacity', 1)
    st($.grid, 'opacity', 1)
    st($.glow, 'opacity', 0)
    for (const el of [$.mark, $.word]) {
      st(el, 'transform', 'none')
      st(el, 'opacity', 0)
    }
    $.word.style.color = ''
    for (const [el, len] of [
      [$.draw, L.draw],
      [$.armL, L.armL],
      [$.armR, L.armR],
    ] as const) {
      el.style.strokeDasharray = `${len} ${len}`
      el.style.strokeDashoffset = String(len)
    }
    $.pulse.style.strokeDasharray = `${PULSE_DASH} ${L.pulse + PULSE_DASH}`
    for (const n of nets) {
      n.el.style.strokeDasharray = `${n.len} ${n.len}`
      n.el.style.strokeDashoffset = String(n.len)
    }
    st($.net, 'opacity', mode === 'full' ? 1 : 0)

    const t0 = performance.now()
    let ready: number | null = null
    let ts: number | null = null
    const settle = () => {
      if (ready === null) ready = performance.now() - t0
    }
    Promise.resolve(opts.ready).then(settle, settle)
    waitTimer = window.setTimeout(() => {
      settle()
      endSoon()
    }, SAFETY.maxWait)

    const ptAt = (t: number) =>
      t < TIMELINE.armR[0]
        ? $.draw.getPointAtLength(L.draw * EASE.draw(seg(t, TIMELINE.draw[0], TIMELINE.draw[1])))
        : $.armR.getPointAtLength(L.armR * EASE.out(seg(t, TIMELINE.armR[0], TIMELINE.armR[1])))
    const pulseAt = (p: number, a: number) => {
      st($.pulseG, 'opacity', p > 0 && p < 1 ? a : 0)
      $.pulse.style.strokeDashoffset = String(PULSE_DASH - p * (L.pulse + PULSE_DASH))
    }
    const complete = () => {
      for (const el of [$.draw, $.armL, $.armR]) el.style.strokeDashoffset = '0'
      mask($.purpleG, null)
      mask($.checkG, null)
      st($.tip, 'opacity', 0)
      st($.tip2, 'opacity', 0)
      st($.cyan, 'opacity', 0)
      st($.ring, 'opacity', 0)
      pulseAt(0, 0)
      st($.word, 'filter', 'none')
      $.word.style.letterSpacing = '0.14em'
    }

    const full = (now: number) => {
      const t = now / FULL_SCALE
      const h0 = TIMELINE.handoff.full * FULL_SCALE
      const tb = Math.min(now, ts === null ? now : ts)
      const breathe = tb > h0 ? 0.86 + 0.14 * Math.cos(((tb - h0) / 2600) * 2 * Math.PI) : 1
      const gl = EASE.out(seg(t, TIMELINE.glow[0], TIMELINE.glow[1]))
      st($.glow, 'opacity', gl * breathe)
      st($.glow, 'transform', `scale(${lerp(0.86, 1, gl)})`)
      st($.mark, 'opacity', 1)

      const p = EASE.draw(seg(t, TIMELINE.draw[0], TIMELINE.draw[1]))
      $.draw.style.strokeDashoffset = String(L.draw * (1 - p))
      mask($.purpleG, p < 1 ? 'bi-mp' : null)
      const pl = EASE.out(seg(t, TIMELINE.armL[0], TIMELINE.armL[1]))
      const pr = EASE.out(seg(t, TIMELINE.armR[0], TIMELINE.armR[1]))
      $.armL.style.strokeDashoffset = String(L.armL * (1 - pl))
      $.armR.style.strokeDashoffset = String(L.armR * (1 - pr))
      mask($.checkG, pr < 1 ? 'bi-mc' : null)

      const tipO = seg(t, 150, 240) * (1 - seg(t, 880, 980))
      const a = ptAt(t)
      const b = ptAt(t - 55)
      $.tip.setAttribute('cx', String(a.x))
      $.tip.setAttribute('cy', String(a.y))
      st($.tip, 'opacity', tipO)
      $.tip2.setAttribute('cx', String(b.x))
      $.tip2.setAttribute('cy', String(b.y))
      st($.tip2, 'opacity', tipO * 0.45)

      const [p0, p1, p2] = TIMELINE.pop
      const s =
        t < p0
          ? lerp(0.97, 1, EASE.out(seg(t, TIMELINE.draw[0], p0)))
          : t < p1
            ? lerp(1, 1.015, EASE.out(seg(t, p0, p1)))
            : lerp(1.015, 1, EASE.inOut(seg(t, p1, p2)))
      st($.markIn, 'transform', `scale(${s})`)

      const c = seg(t, TIMELINE.cyan[0], TIMELINE.cyan[1])
      const ca = c <= 0 || c >= 1 ? 0 : c < 0.16 ? c / 0.16 : 1 - (c - 0.16) / 0.84
      st($.cyan, 'opacity', 0.55 * ca)
      st($.cyan, 'transform', `scale(${lerp(0.7, 1.25, EASE.out(c))})`)
      const r = seg(t, TIMELINE.ring[0], TIMELINE.ring[1])
      $.ring.setAttribute('r', String(lerp(14, 72, EASE.out(r))))
      st($.ring, 'opacity', r > 0 && r < 1 ? 0.32 * (1 - r) : 0)

      if (t < TIMELINE.pulse[1] + 50) {
        pulseAt(EASE.inOut(seg(t, TIMELINE.pulse[0], TIMELINE.pulse[1])), 0.6)
      } else if (ts === null && now > h0 + 600) {
        pulseAt(EASE.inOut(seg((now - h0 - 600) % TIMELINE.idleEvery, 0, 900)), 0.2)
      } else {
        pulseAt(0, 0)
      }

      nets.forEach((n, i) => {
        const [from, to] = TIMELINE.net[i] ?? TIMELINE.net[0]
        n.p = EASE.inOut(seg(t, from, to))
        n.el.style.strokeDashoffset = String(n.len * (1 - n.p))
      })
      for (const node of nodes) {
        let v = Math.min(1, Math.max(0, ((nets[node.net]?.p ?? 0) - node.threshold) * 10))
        if (node.result) v *= 1 + 1.4 * Math.sin(Math.PI * seg(t, 880, 1180))
        st(node.el, 'opacity', v)
      }
      cells.forEach((el, i) => {
        const [from, to] = TIMELINE.cells[i] ?? TIMELINE.cells[0]
        st(el, 'opacity', Math.sin(Math.PI * seg(t, from, to)))
      })
      st($.net, 'opacity', 1 - EASE.inOut(seg(t, TIMELINE.netOut[0], TIMELINE.netOut[1])))

      const w = EASE.out(seg(t, TIMELINE.word[0], TIMELINE.word[1]))
      st($.word, 'opacity', w)
      if (ts === null) st($.word, 'transform', `translateY(${8 * (1 - w)}px)`)
      st($.word, 'filter', w < 1 ? `blur(${5 * (1 - w)}px)` : 'none')
      $.word.style.letterSpacing = `${lerp(0.2, 0.14, w)}em`
    }

    const quick = (t: number, dur: number, scaleFrom: number, glowMax: number) => {
      const f = EASE.out(seg(t, 0, dur))
      st($.glow, 'opacity', f * glowMax)
      st($.glow, 'transform', 'none')
      st($.mark, 'opacity', f)
      st($.markIn, 'transform', `scale(${lerp(scaleFrom, 1, f)})`)
      st($.word, 'opacity', f)
    }

    /**
     * Where the intro mark has to land so its artwork covers the target's. The target may draw the
     * same artwork in a different viewBox (the `BrandMark` asset has a margin around it), which it
     * declares in `data-bi-viewbox`; matching the boxes alone would land the mark offset and small.
     */
    const artBox = (target: Styled) => {
      const r = target.getBoundingClientRect()
      const vb = viewBoxOf(target.dataset.biViewbox)
      if (!vb || !markViewBox) return { left: r.left, top: r.top, width: r.width }
      const k = Math.min(r.width / vb.w, r.height / vb.h)
      return {
        left: r.left + (r.width - vb.w * k) / 2 + (markViewBox.x - vb.x) * k,
        top: r.top + (r.height - vb.h * k) / 2 + (markViewBox.y - vb.y) * k,
        width: markViewBox.w * k,
      }
    }

    /**
     * The app mounts while the intro plays, so the lockup and the regions are looked up at handoff
     * rather than at start. Leaves `flight` unset when there is no visible lockup to fly to.
     */
    const takeOff = () => {
      const mark = styledAll(document, '[data-bi="tMark"]').find(isShown)
      const markFrom = $.mark.getBoundingClientRect()
      if (!mark || markFrom.width <= 0) return
      const word = styledAll(document, '[data-bi="tWord"]').find(isShown) ?? null
      const wordFrom = $.word.getBoundingClientRect()

      const visible = styledAll(document, '[data-bi-layer]')
        .filter(
          (el) =>
            (el instanceof HTMLElement && el.offsetParent !== null) || el.getClientRects().length,
        )
        // The lockup must not ride on a staggered region, or its position would move mid-flight.
        .filter((el) => !el.contains(mark) && !(word && el.contains(word)))
      const order = [...new Set(visible.map((el) => Number(el.dataset.biLayer) || 0))].sort(
        (a, b) => a - b,
      )
      const layers = visible.map((el) => ({
        el,
        // Regions sharing a number move as one step of the stagger.
        slot: order.indexOf(Number(el.dataset.biLayer) || 0),
        dx: Number(el.dataset.biDx) || 0,
        dy: Number(el.dataset.biDy) || 0,
      }))

      let wordColor: Flight['wordColor'] = null
      const wordType = word ? { from: typesetOf($.word), to: typesetOf(word) } : null
      if (word) {
        const from = window.getComputedStyle($.word).color
        const to = window.getComputedStyle(word).color
        if (from && to && from !== to) wordColor = [from, to]
      }

      // Recorded before anything is touched, so whatever happens next `release` can undo it.
      flight = { mark, word, layers, slots: order.length, markFrom, wordFrom, wordColor, wordType }

      // The engine sets these every frame. An element's own transition (the collapsed rail's mark
      // has one on opacity) would chase those values and turn the swap into a visible fade.
      for (const el of [mark, word, ...layers.map((layer) => layer.el)]) {
        if (el) el.style.transition = 'none'
      }
      for (const el of word ? [mark, word] : [mark]) st(el, 'opacity', 0)
      for (const layer of layers) {
        st(layer.el, 'opacity', 0)
        st(layer.el, 'transform', `translate(${layer.dx}px,${layer.dy}px)`)
      }
    }

    const fadeOut = (h: number) => {
      overlay.style.opacity = String(1 - seg(h, 0, TIMELINE.fade[0]))
      return h >= TIMELINE.fade[1]
    }

    const handoff = (h: number) => {
      if (!flight) return fadeOut(h)
      const fl = flight
      const fly = mode === 'fast' ? TIMELINE.fly.fast : TIMELINE.fly.full
      const f = EASE.fluid(seg(h, 0, fly))
      const fw = EASE.fluid(seg(h, 30, fly + 30))
      const fx = 1 - EASE.out(seg(h, 0, 380))
      const veil = EASE.inOut(seg(h, 60, 520))

      // Measured every frame, not once: the lockup can still be settling (its own entrance, a font
      // arriving) and the mark has to be exactly on it when the two are swapped.
      const m = artBox(fl.mark)
      const ms = m.width / fl.markFrom.width
      st(
        $.mark,
        'transform',
        `translate(${(m.left - fl.markFrom.left) * f}px,${(m.top - fl.markFrom.top) * f}px) scale(${lerp(1, ms, f)})`,
      )
      if (fl.word && fl.wordType && fl.wordFrom.height > 0) {
        const d = fl.word.getBoundingClientRect()
        const { from, to } = fl.wordType
        // By font size, not box height: the lockup's line box is taller than its letters. The
        // letters then land centred in that box, and weight and tracking turn into the lockup's,
        // so the swap at the end changes nothing on screen.
        const ws = to.size / from.size
        const top = d.top + (d.height - fl.wordFrom.height * ws) / 2
        st(
          $.word,
          'transform',
          `translate(${(d.left - fl.wordFrom.left) * fw}px,${(top - fl.wordFrom.top) * fw}px) scale(${lerp(1, ws, fw)})`,
        )
        $.word.style.fontWeight = String(lerp(from.weight, to.weight, fw))
        $.word.style.letterSpacing = `${lerp(from.spacing, to.spacing, fw)}em`
        // The overlay is dark in both themes; the lockup's ink is the theme's. Follow the plate.
        if (fl.wordColor) {
          $.word.style.color = `color-mix(in srgb, ${fl.wordColor[1]} ${veil * 100}%, ${fl.wordColor[0]})`
        }
      } else {
        st($.word, 'opacity', fx)
      }

      st($.bg, 'opacity', 1 - veil)
      st($.grid, 'opacity', fx)
      st($.glow, 'opacity', (Number($.glow.style.opacity) || 0) * fx)
      for (const layer of fl.layers) {
        const d = TIMELINE.layerDelay + layer.slot * TIMELINE.stagger
        const lp = EASE.fluid(seg(h, d, d + TIMELINE.layerDur))
        st(layer.el, 'opacity', lp)
        st(
          layer.el,
          'transform',
          lp >= 1 ? 'none' : `translate(${layer.dx * (1 - lp)}px,${layer.dy * (1 - lp)}px)`,
        )
      }
      if (h >= fly + 40) {
        st(fl.mark, 'opacity', 1)
        if (fl.word) st(fl.word, 'opacity', 1)
        st($.mark, 'opacity', 0)
        st($.word, 'opacity', 0)
      }
      return (
        h >=
        Math.max(
          fly + 60,
          TIMELINE.layerDelay + (fl.slots - 1) * TIMELINE.stagger + TIMELINE.layerDur,
        )
      )
    }

    if (mode !== 'full') complete()

    const pace = mode === 'full' ? FULL_SCALE : 1

    const tick = (now: number) => {
      if (stopped) return
      try {
        const t = now - t0
        if (ts === null && ready !== null && t >= TIMELINE.handoff[mode] * pace) {
          ts = t
          if (mode === 'full') {
            full(t)
            complete()
          }
          if (!reduced) takeOff()
          overlay.style.pointerEvents = 'none'
        }
        if (mode === 'full') full(t)
        else if (mode === 'fast') quick(t, 260, 0.98, 0.8)
        else quick(t, 150, 1, 0.6)
        if (ts !== null && handoff((t - ts) / pace)) {
          finish()
          return
        }
      } catch (error) {
        if (import.meta.env.DEV) console.warn('Boot intro ended early: a frame failed.', error)
        finish()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  } catch (error) {
    // Something the intro needs is not there (markup changed, no SVG geometry in this engine).
    // The app must still open.
    if (import.meta.env.DEV) console.warn('Boot intro skipped: it could not start.', error)
    finish()
  }

  return { stop: halt }
}
