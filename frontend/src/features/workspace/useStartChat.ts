import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useCreateChat } from '@/api/queries'
import { chatPath } from '@/routes/paths'

interface StartRequest {
  isolated: boolean
  text?: string
}

export function useStartChat(onOpened: () => void) {
  const location = useLocation()
  const navigate = useNavigate()
  const { mutateAsync } = useCreateChat()
  const route = useRef<{ pending: boolean } | null>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<StartRequest | null>(null)

  useLayoutEffect(() => {
    route.current = { pending: false }
    setPending(false)
    setFailed(null)
    return () => {
      route.current = null
    }
  }, [location])

  const start = async (request: StartRequest) => {
    const origin = route.current
    if (!origin || origin.pending) return
    origin.pending = true
    // Browser history can move before React commits the new router location.
    const href = window.location.href
    const historyKey = window.history.state?.key
    setPending(true)
    setFailed(null)

    const { isolated, text } = request
    const chat = await mutateAsync(isolated ? { isolated_plan: true } : undefined).catch(() => null)
    if (
      route.current !== origin ||
      window.location.href !== href ||
      window.history.state?.key !== historyKey
    )
      return

    if (!chat) {
      origin.pending = false
      setPending(false)
      setFailed(request)
      return
    }

    onOpened()
    const state = text ? (isolated ? { first: { text } } : { firstMessage: text }) : null
    navigate(chatPath(chat.id), { state })
  }

  return { start, pending, failed }
}
