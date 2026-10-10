import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ChatHistoryRow } from './ChatHistoryRow'

it('keeps a collapsed chat in one control and opens its actions without switching', async () => {
  const select = vi.fn()
  render(
    <MemoryRouter>
      <ChatHistoryRow
        id="demo"
        title="Demo chat"
        active
        collapsed
        disabled={false}
        onSelect={select}
        onRename={vi.fn()}
        onDelete={vi.fn()}
      />
    </MemoryRouter>,
  )
  expect(screen.getAllByRole('button')).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Demo chat' }))
  expect(select).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('menuitem', { name: 'Open chat' }))
  expect(select).toHaveBeenCalledOnce()
})
