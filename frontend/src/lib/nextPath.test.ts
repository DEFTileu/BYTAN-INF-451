import { describe, expect, it } from 'vitest'

import { isSafeNextPath, resolveNextPath } from '@/lib/nextPath'

describe('isSafeNextPath', () => {
  it('accepts a same-origin relative path', () => {
    expect(isSafeNextPath('/courses')).toBe(true)
    expect(isSafeNextPath('/courses?search=db')).toBe(true)
  })

  it('rejects an absolute URL', () => {
    expect(isSafeNextPath('https://evil.example')).toBe(false)
    expect(isSafeNextPath('http://evil.example/courses')).toBe(false)
  })

  it('rejects a protocol-relative URL', () => {
    expect(isSafeNextPath('//evil.example')).toBe(false)
  })

  it('rejects a backslash variant of a protocol-relative URL', () => {
    expect(isSafeNextPath('/\\evil.example')).toBe(false)
  })

  it('rejects a value that does not start with a slash', () => {
    expect(isSafeNextPath('courses')).toBe(false)
  })
})

describe('resolveNextPath', () => {
  it('falls back to the default authenticated path when next is absent', () => {
    expect(resolveNextPath(null)).toBe('/courses')
  })

  it('falls back to the default authenticated path when next is unsafe', () => {
    expect(resolveNextPath('https://evil.example')).toBe('/courses')
    expect(resolveNextPath('//evil.example')).toBe('/courses')
  })

  it('returns the safe relative path unchanged', () => {
    expect(resolveNextPath('/courses?search=db')).toBe('/courses?search=db')
  })
})
