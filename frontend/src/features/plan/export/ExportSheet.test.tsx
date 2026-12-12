import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPane } from '../renderPane'
import * as raster from './rasterise'

const png = new Blob(['png'], { type: 'image/png' })

beforeEach(() => {
  vi.spyOn(raster, 'svgToPng').mockResolvedValue(png)
  vi.spyOn(raster, 'saveBlob').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'canShare')
  Reflect.deleteProperty(navigator, 'share')
})

const open = async (overrides = {}, view = {}) => {
  renderPane('midway', { language: 'en', ...overrides }, view)
  await userEvent.click(screen.getByRole('button', { name: 'Save image' }))
}

describe('save the timetable as an image', () => {
  it('opens a sheet with the preview, a privacy note and the format switch', async () => {
    await open()
    expect(
      screen.getByRole('dialog', { name: 'Save the timetable as an image' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'How the image will look' })).toBeInTheDocument()
    expect(screen.getByText('No name or student ID on the image')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Phone · 4:5' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Wide · 16:9' }))
    expect(screen.getByRole('radio', { name: 'Wide · 16:9' })).toBeChecked()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps Tab inside the sheet and returns focus to the button that opened it', async () => {
    await open()
    const dialog = screen.getByRole('dialog')
    for (let i = 0; i < 8; i++) {
      await userEvent.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
    await userEvent.tab({ shift: true })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Save image' })).toHaveFocus()
  })

  it('keeps Shift+Tab inside the sheet right after it opens', async () => {
    await open()
    const dialog = screen.getByRole('dialog')
    await userEvent.tab({ shift: true })
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    expect(document.activeElement).not.toBe(dialog)
  })

  it('counts the plan courses beside its credits and notes each course the timetable lacks', async () => {
    renderPane('unplaced', { language: 'en' })
    await userEvent.click(screen.getByRole('button', { name: 'Save image' }))
    await userEvent.click(screen.getByRole('button', { name: 'Download PNG' }))
    await waitFor(() => expect(raster.svgToPng).toHaveBeenCalled())
    const svg = String(vi.mocked(raster.svgToPng).mock.calls[0]?.[0])
    expect(svg).toContain('24 credits · 4 courses')
    expect(svg).toContain('INF361: not in the timetable, no section fits your conditions')
    expect(svg).toContain('INF271: not in the timetable, no room without a conflict')
  })

  it('downloads a PNG', async () => {
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Download PNG' }))
    await waitFor(() => expect(raster.saveBlob).toHaveBeenCalledWith(png, 'bytan-timetable.png'))
  })

  it('says so when the image cannot be made', async () => {
    vi.spyOn(raster, 'svgToPng').mockRejectedValue(new Error('no canvas'))
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Download PNG' }))
    expect(await screen.findByText('Could not make the image. Try again')).toBeInTheDocument()
  })

  it('is disabled with a reason while the timetable is not built', () => {
    renderPane('midway', { language: 'en' }, { timetable: null })
    const button = screen.getByRole('button', { name: 'Save image' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('Nothing to save: the timetable is not built')
  })

  it('is disabled when the plan reports a clash', () => {
    renderPane(
      'midway',
      { language: 'en' },
      { issues: [{ code: 'timetable_conflict', severity: 'blocking', ref: null, message: 'x' }] },
    )
    expect(screen.getByRole('button', { name: 'Save image' })).toHaveAccessibleDescription(
      'The timetable has a conflict',
    )
  })

  it('offers Share on a phone when the browser can share files', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { canShare: () => true, share })
    await open({ compact: true })
    await userEvent.click(screen.getByRole('button', { name: 'Share…' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(share.mock.calls[0]?.[0].files[0].name).toBe('bytan-timetable.png')
  })

  it('leaves out Share on a phone that cannot share files', async () => {
    await open({ compact: true })
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share…' })).not.toBeInTheDocument()
  })
})
