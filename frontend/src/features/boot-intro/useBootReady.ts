import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useAuth } from '@/features/auth/useAuth'

function createGate() {
  let open = () => {}
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open }
}

/**
 * A promise that settles once the app under the boot intro is ready to be revealed: the session
 * check has resolved and, for a signed-in visitor, the screen they landed on has no request still
 * in flight. An anonymous visitor is ready as soon as the session check says so.
 */
export function useBootReady(): Promise<void> {
  const { isLoading, isAuthenticated } = useAuth()
  const queryClient = useQueryClient()
  const fetching = useIsFetching()
  const [gate] = useState(createGate)

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated) {
      gate.open()
      return
    }
    // One task later, and read from the client rather than from `fetching`: the screen behind the
    // session check mounts in the same commit that resolves it, and its queries only start in its
    // own effects. `fetching` is what re-runs this once they settle.
    const id = window.setTimeout(() => {
      if (queryClient.isFetching() === 0) gate.open()
    }, 0)
    return () => window.clearTimeout(id)
  }, [isLoading, isAuthenticated, fetching, queryClient, gate])

  return gate.promise
}
