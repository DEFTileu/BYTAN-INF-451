import { describe, expect, it } from 'vitest'

import { characterCount, validateEmail, validateNewPassword } from '@/lib/validation'

// These moved out of LoginForm/RegisterForm unchanged; the strings are the contract both forms and
// the settings screen render, so they are pinned here.
describe('validateEmail', () => {
  it.each([
    ['', 'Enter your email.'],
    ['   ', 'Enter your email.'],
    ['not-an-email', 'Enter a valid email address.'],
    ['someone@gmail.com', 'Use an @sdu.edu.kz email address.'],
    // What Pydantic's EmailStr rejects must not pass here and fail as a 422 later.
    ['.lead@sdu.edu.kz', 'Enter a valid email address.'],
    ['double..dot@sdu.edu.kz', 'Enter a valid email address.'],
    ['trail.@sdu.edu.kz', 'Enter a valid email address.'],
    ['a@sdu..edu.kz', 'Enter a valid email address.'],
    // …and what it accepts must still pass, or an existing account could not log in.
    ["o'brien+bytan@sdu.edu.kz", undefined],
    ['äsel@sdu.edu.kz', undefined],
    [' Someone@SDU.edu.kz ', undefined],
  ])('%j → %j', (value, expected) => {
    expect(validateEmail(value)).toBe(expected)
  })
})

describe('validateNewPassword', () => {
  it('requires a value, naming the field the caller asks for', () => {
    expect(validateNewPassword('')).toBe('Enter a password.')
    expect(validateNewPassword('', 'Enter a new password.')).toBe('Enter a new password.')
  })

  it('enforces the 8-character floor and nothing else', () => {
    expect(validateNewPassword('1234567')).toBe('Password must be at least 8 characters.')
    expect(validateNewPassword('12345678')).toBeUndefined()
  })

  it('counts code points, as Pydantic does, not UTF-16 units', () => {
    expect('😀😀😀😀'.length).toBe(8)
    expect(characterCount('😀😀😀😀')).toBe(4)
    expect(validateNewPassword('😀😀😀😀')).toBe('Password must be at least 8 characters.')
    expect(validateNewPassword('😀😀😀😀😀😀😀😀')).toBeUndefined()
  })
})
