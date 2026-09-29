import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useStoredSize } from '@/hooks/useStoredSize'

const KEY = 'bytan.test.size'

beforeEach(() => window.localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('useStoredSize', () => {
  it('restores a size saved earlier', () => {
    window.localStorage.setItem(KEY, '312')
    const { result } = renderHook(() => useStoredSize(KEY))
    expect(result.current[0]).toBe(312)
  })

  it.each(['abc', '', '0', '-40'])('treats %j as never resized, not as a width', (stored) => {
    window.localStorage.setItem(KEY, stored)
    const { result } = renderHook(() => useStoredSize(KEY))
    // A 0px rail is a broken layout, not a preference.
    expect(result.current[0]).toBeNull()
  })

  it('saves rounded, and forgets on null', () => {
    const { result } = renderHook(() => useStoredSize(KEY))

    act(() => result.current[1](301.6))
    expect(result.current[0]).toBe(301.6)
    expect(window.localStorage.getItem(KEY)).toBe('302')

    act(() => result.current[1](null))
    expect(result.current[0]).toBeNull()
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })

  it('still works for this visit when storage throws', () => {
    vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { result } = renderHook(() => useStoredSize(KEY))
    expect(result.current[0]).toBeNull()

    act(() => result.current[1](300))
    expect(result.current[0]).toBe(300)
  })
})
