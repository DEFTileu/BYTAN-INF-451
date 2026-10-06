import { useLayoutEffect, useRef } from 'react'

import { BootIntroOverlay } from '@/features/boot-intro/BootIntroOverlay'
import {
  pickMode,
  runBootIntro,
  type BootIntroControl,
  type BootIntroMode,
} from '@/features/boot-intro/engine'
import { useBootReady } from '@/features/boot-intro/useBootReady'

const WORDMARK_FACE = '400 60px Fraunces'
/** The longest the intro waits for the wordmark's face before starting without it. */
const FACE_WAIT_MS = 300

/**
 * Calls `start` once the wordmark's face is usable — at once when it already is, or when this
 * browser cannot say. The intro measures the wordmark to land it, so a face that arrived mid-intro
 * would move the word under the flight. Returns a cancel.
 */
function afterWordmarkFace(start: () => void) {
  let waiting = true
  const go = () => {
    if (!waiting) return
    waiting = false
    start()
  }
  let pending: Promise<unknown> | null = null
  try {
    if ('fonts' in document && !document.fonts.check(WORDMARK_FACE)) {
      pending = document.fonts.load(WORDMARK_FACE)
    }
  } catch {
    // An engine that rejects the font shorthand: start without waiting.
  }
  if (!pending) {
    go()
    return () => {}
  }
  const timer = window.setTimeout(go, FACE_WAIT_MS)
  pending.then(go, go)
  return () => {
    waiting = false
    window.clearTimeout(timer)
  }
}

/**
 * Plays the intro once and reports when it is over. Everything that re-renders while it runs — the
 * readiness of the app underneath — lives here, so it all goes away with the overlay.
 */
export function BootIntroPlayer({ onDone }: { onDone: () => void }) {
  const ready = useBootReady()
  const overlayRef = useRef<HTMLDivElement>(null)
  // Picked once per page load. `pickMode` records the visit, so asking again — as StrictMode's
  // second effect run would — answers "fast" for a first visit.
  const modeRef = useRef<BootIntroMode | null>(null)

  useLayoutEffect(() => {
    const overlay = overlayRef.current
    if (!overlay) return
    modeRef.current ??= pickMode()
    const mode = modeRef.current
    let intro: BootIntroControl | null = null
    const cancel = afterWordmarkFace(() => {
      intro = runBootIntro(overlay, { mode, ready, onDone })
    })
    return () => {
      cancel()
      intro?.stop()
    }
  }, [ready, onDone])

  return <BootIntroOverlay ref={overlayRef} />
}
