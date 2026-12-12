import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'

import { ME } from '@/features/chat/fixtures'
import { CHAT } from '@/features/chat/v2/strings'

import { ChatDrawer } from './ChatDrawer'
import { Sidebar } from './Sidebar'

const noop = () => {}
const common = {
  chats: [],
  activeId: undefined,
  me: ME,
  onNewChat: noop,
  onOpenChat: noop,
  onOpenProfile: noop,
  onTour: noop,
}

it.each([false, true])('links to the course catalog (collapsed: %s)', (collapsed) => {
  render(
    <MemoryRouter>
      <Sidebar collapsed={collapsed} onToggle={noop} {...common} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: 'Course catalog' })).toHaveAttribute('href', '/catalog')
})

it('links to the course catalog from the phone drawer, in the chat language', () => {
  render(
    <MemoryRouter>
      <ChatDrawer open onClose={noop} words={CHAT.ru.sidebar} {...common} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: 'Каталог курсов' })).toHaveAttribute('href', '/catalog')
})
