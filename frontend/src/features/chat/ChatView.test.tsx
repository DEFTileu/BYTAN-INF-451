import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Message } from '@/api/types'
import { ChatView, type ChatViewProps } from './ChatView'
import type { LiveTurn } from './useChatStream'

const userMsg = (text: string): Message => ({
  id: 'u-1',
  role: 'user',
  text,
  tools: [],
  cards: [],
  question: null,
  created_at: '2026-11-12T09:00:00Z',
})

const liveErrored = (text: string): LiveTurn => ({
  chatId: 'c1',
  payload: { text },
  status: 'error',
  tools: [],
  text: '',
  cards: [],
  question: null,
  variants: null,
})

function renderView(props: Partial<ChatViewProps>) {
  const noop = vi.fn()
  return render(
    <ChatView
      messages={[]}
      live={null}
      streaming={false}
      plan={[]}
      limit={21}
      courses={0}
      credits={0}
      onSuggest={noop}
      onSend={noop}
      onStop={noop}
      onRetry={noop}
      {...props}
    />,
  )
}

describe('ChatView live user bubble', () => {
  it('hides the live bubble when the refetched chat already ends with the same user message', () => {
    renderView({
      messages: [userMsg('Am I eligible for INF351?')],
      live: liveErrored('Am I eligible for INF351?'),
    })
    expect(screen.getAllByText('Am I eligible for INF351?')).toHaveLength(1)
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('shows the live bubble while the message is not persisted yet', () => {
    renderView({ messages: [], live: liveErrored('Compare') })
    expect(screen.getAllByText('Compare')).toHaveLength(1)
  })

  it('keeps the live bubble when the last persisted message is a different user message', () => {
    renderView({ messages: [userMsg('Earlier question')], live: liveErrored('Compare') })
    expect(screen.getByText('Compare')).toBeInTheDocument()
    expect(screen.getByText('Earlier question')).toBeInTheDocument()
  })
})
