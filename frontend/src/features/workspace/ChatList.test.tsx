import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { CHAT } from '@/features/chat/v2/strings'
import { ChatList } from './ChatList'

describe('ChatList', () => {
  it('names a chat the server has not titled yet in the sidebar language', () => {
    render(
      <ChatList
        chats={[
          { id: 'c1', title: 'New chat', meta: '', updated_at: '2027-08-20T09:30:00Z' },
          { id: 'c2', title: 'свободная пятница', meta: '', updated_at: '2027-08-20T09:31:00Z' },
        ]}
        activeId="c1"
        onOpen={() => {}}
        emptyText=""
        words={CHAT.ru.sidebar}
      />,
    )
    expect(screen.getByRole('button', { name: /Новый чат/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /свободная пятница/ })).toBeInTheDocument()
    expect(screen.queryByText('New chat')).not.toBeInTheDocument()
  })
})
