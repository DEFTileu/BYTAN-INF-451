import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SavedPlan } from '@/api/types'

import { COURSES, PLAN, VARIANT_B, VARIANTS } from './fixtures'
import { TimetablePane } from './TimetablePane'
import type { TimetablePaneProps } from './types'

const SAVED: SavedPlan = { variant: VARIANT_B, saved_at: '2026-11-10T09:00:00Z' }

function props(overrides: Partial<TimetablePaneProps> = {}): TimetablePaneProps {
  return {
    status: 'ready',
    variants: VARIANTS,
    saved: null,
    activeVariantId: 'A',
    onSelectVariant: vi.fn(),
    onSave: vi.fn(),
    saving: false,
    courses: COURSES,
    plan: PLAN,
    compact: false,
    ...overrides,
  }
}

const block = (name: string) => screen.getByRole('group', { name })

describe('TimetablePane desktop grid', () => {
  it('places a 08:30–10:20 meeting at the top with two periods of height', () => {
    render(<TimetablePane {...props()} />)
    expect(block('INF351 lecture, Thursday 08:30–10:20, room C-201')).toHaveStyle({
      top: '0px',
      height: '86px',
    })
  })

  it('draws lecture, practice and lab with different shapes', () => {
    render(<TimetablePane {...props()} />)
    const lecture = block('INF351 lecture, Thursday 08:30–10:20, room C-201')
    const practice = block('INF351 practice, Thursday 13:30–15:20, room B-204')
    const lab = block('INF372 lab, Friday 13:30–15:20, room C-107')
    expect(lecture.className).not.toBe(practice.className)
    expect(lab.className).not.toBe(practice.className)
    expect(lab.className).not.toBe(lecture.className)
    expect(practice).toHaveClass('bg-surface')
  })

  it('draws clashing meetings side by side at half width', () => {
    render(<TimetablePane {...props()} />)
    const mat = block('MAT271 practice, Wednesday 13:30–15:20, room A-108')
    const inf = block('INF271 lecture, Wednesday 13:30–15:20, room C-201')
    expect(mat).toHaveStyle({ width: '50%' })
    expect(inf).toHaveStyle({ width: '50%' })
    expect(mat).toHaveStyle({ left: '0%' })
    expect(inf).toHaveStyle({ left: '50%' })
    expect(screen.getByRole('alert')).toHaveTextContent('1 conflict · Wednesday 13:30–15:20')
  })

  it('shows the status line and the variant switch', async () => {
    const onSelectVariant = vi.fn()
    render(<TimetablePane {...props({ onSelectVariant })} />)
    expect(screen.getByRole('status')).toHaveTextContent('1 conflict')
    await userEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(onSelectVariant).toHaveBeenCalledWith('B')
  })

  it('shows shimmer placeholders while building', () => {
    const { container } = render(
      <TimetablePane {...props({ status: 'building', variants: [], activeVariantId: null })} />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Building…')
    expect(container.querySelectorAll('.anim-shimmer').length).toBeGreaterThan(0)
  })

  it('compares variants and marks the one with fewest early starts', async () => {
    const onSelectVariant = vi.fn()
    render(<TimetablePane {...props({ onSelectVariant })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }))
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Fewest early starts')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Variant B/ }))
    expect(onSelectVariant).toHaveBeenCalledWith('B')
  })

  it('saves the active variant and shows the saving state', async () => {
    const onSave = vi.fn()
    const { rerender } = render(<TimetablePane {...props({ onSave })} />)
    await userEvent.click(screen.getByRole('button', { name: 'Save this variant' }))
    expect(onSave).toHaveBeenCalledWith('A')
    rerender(<TimetablePane {...props({ onSave, saving: true })} />)
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled()
  })

  it('counts the saved checklist and ticks sections off locally', async () => {
    render(<TimetablePane {...props({ saved: SAVED, activeVariantId: 'B' })} />)
    expect(screen.getByRole('status')).toHaveTextContent('Saved · variant B')
    expect(screen.getByText('0 of 4 done')).toBeInTheDocument()
    const row = screen.getByRole('checkbox', { name: /INF351-01N/ })
    expect(row).toBeInTheDocument()
    expect(row.closest('label')).toHaveTextContent('Mon 13:30')
    await userEvent.click(row)
    expect(screen.getByText('1 of 4 done')).toBeInTheDocument()
  })

  it('shows the transcript placeholder when data is missing', () => {
    render(
      <TimetablePane {...props({ status: 'missing_data', variants: [], activeVariantId: null })} />,
    )
    expect(screen.getByText('Waiting for your transcript')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Needs your data')
  })
})

describe('TimetablePane phone layout', () => {
  beforeEach(() => {
    // A Thursday, so the default day is Thu.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 12, 12, 0))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens on today and lists its classes', () => {
    render(<TimetablePane {...props({ compact: true })} />)
    expect(screen.getByRole('tab', { name: /Thu/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('08:30–10:20 · 2 × 50 min')).toBeInTheDocument()
    expect(screen.getByText('13:30–15:20 · 2 × 50 min')).toBeInTheDocument()
  })

  it('switches day and shows that day agenda', async () => {
    render(<TimetablePane {...props({ compact: true })} />)
    await userEvent.click(screen.getByRole('tab', { name: /Fri/ }))
    expect(screen.getByText('13:30–15:20 · 2 × 50 min')).toBeInTheDocument()
    expect(screen.queryByText('08:30–10:20 · 2 × 50 min')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: /Mon/ }))
    expect(screen.getByText('No classes this day')).toBeInTheDocument()
  })

  it('switches to the compact week grid', async () => {
    render(<TimetablePane {...props({ compact: true })} />)
    await userEvent.click(screen.getByRole('radio', { name: 'Week' }))
    expect(screen.queryByRole('tab', { name: /Fri/ })).not.toBeInTheDocument()
    expect(block('INF372 lab, Friday 13:30–15:20, room C-107')).toHaveStyle({
      top: '170px',
      height: '64px',
    })
  })
})
