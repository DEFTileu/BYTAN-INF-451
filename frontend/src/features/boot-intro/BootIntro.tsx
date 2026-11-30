import { useCallback, useEffect, useState } from 'react'

import { BootIntroPlayer } from '@/features/boot-intro/BootIntroPlayer'

const DEMO_PATH = '/demo'

function opensOnDemo() {
  const { pathname } = window.location
  return pathname === DEMO_PATH || pathname.startsWith(`${DEMO_PATH}/`)
}

/**
 * The boot intro: the logo draws itself over the app while it loads, then lands in the header
 * lockup of the screen underneath as that screen builds up around it (BYTAN-87).
 *
 * Mounted once, beside the router rather than inside it, so it starts before the session check and
 * no navigation can replay it. It removes itself when the intro reports done. Never on `/demo`.
 */
export function BootIntro() {
  const [done, setDone] = useState(opensOnDemo)
  const finish = useCallback(() => setDone(true), [])
  // Entrances that would play unseen under the overlay wait for this (index.css, `.boot-wait`).
  useEffect(() => {
    if (done) document.documentElement.dataset.boot = 'done'
  }, [done])

  if (done) return null
  return <BootIntroPlayer onDone={finish} />
}
