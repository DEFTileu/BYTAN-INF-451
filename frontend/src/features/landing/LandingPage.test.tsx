import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { LandingPage } from '@/features/landing/LandingPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  )

describe('LandingPage', () => {
  it('renders the headline and links into the app and in-page sections', () => {
    renderPage()

    expect(
      screen.getByRole('heading', { level: 1, name: 'Registration week, untangled.' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '#how')
    expect(screen.getByRole('link', { name: 'Try it' })).toHaveAttribute('href', '#try')
    expect(screen.getByRole('link', { name: 'FAQ' })).toHaveAttribute('href', '#faq')
    for (const link of screen.getAllByRole('link', { name: 'Start planning' })) {
      expect(link).toHaveAttribute('href', '/login')
    }
  })

  it('reports the new week when a wish is switched on', async () => {
    renderPage()
    const summary = screen.getByText(/days on campus, /)
    expect(summary).toHaveTextContent('5 days on campus, 08:30 first class')

    await userEvent.click(screen.getByRole('switch', { name: 'Keep Friday free' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Nothing before 10:30' }))

    expect(screen.getByRole('switch', { name: 'Keep Friday free' })).toBeChecked()
    expect(summary).toHaveTextContent('4 days on campus, 10:30 first class')
  })
})
