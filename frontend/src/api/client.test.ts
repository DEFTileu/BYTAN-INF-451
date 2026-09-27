import { describe, expect, it } from 'vitest'

import { client } from '@/api/generated/client.gen'

import { ApiError, unwrap } from '@/api/client'

function response(status: number): Response {
  return new Response(null, { status })
}

describe('client configuration', () => {
  it('sends credentials, so the session cookie survives a cross-origin API', () => {
    // In production the app and the API are separate origins. `fetch` defaults to
    // `credentials: 'same-origin'`, which drops the httpOnly session cookie and leaves every
    // request after login anonymous — see BYTAN-50. This asserts the fix cannot regress.
    expect(client.getConfig().credentials).toBe('include')
  })
})

describe('ApiError', () => {
  it('reads code and message out of the BYTAN error envelope', () => {
    const error = new ApiError(409, {
      error: { code: 'section_full', message: 'Section INF451-01P has no free seats.' },
    })

    expect(error.code).toBe('section_full')
    expect(error.message).toBe('Section INF451-01P has no free seats.')
  })

  it('falls back safely when the body is not an envelope', () => {
    const error = new ApiError(500, 'gateway exploded')

    expect(error.code).toBe('unknown_error')
    expect(error.message).toContain('500')
  })

  it('treats server errors as retryable and client errors as not', () => {
    expect(new ApiError(503, undefined).retryable).toBe(true)
    expect(new ApiError(429, undefined).retryable).toBe(true)
    expect(new ApiError(404, undefined).retryable).toBe(false)
  })
})

describe('unwrap', () => {
  it('returns the data on success', async () => {
    const result = await unwrap(Promise.resolve({ data: { total: 1 }, response: response(200) }))

    expect(result).toEqual({ total: 1 })
  })

  it('throws an ApiError when the response carries one', async () => {
    await expect(
      unwrap(
        Promise.resolve({
          error: { error: { code: 'not_found', message: 'No such course.' } },
          response: response(404),
        }),
      ),
    ).rejects.toMatchObject({ code: 'not_found', status: 404 })
  })

  it('throws rather than resolving undefined when a 2xx carries no body', async () => {
    await expect(unwrap(Promise.resolve({ response: response(200) }))).rejects.toBeInstanceOf(
      ApiError,
    )
  })
})

describe("FastAPI's request-validation 422", () => {
  it('normalizes to validation_error and keys each message by the field its loc names', () => {
    const error = new ApiError(422, {
      detail: [
        { loc: ['body', 'new_password'], msg: 'String should have at least 8 characters' },
        { loc: ['body', 'new_password'], msg: 'a second complaint about the same field' },
        { loc: ['body', 'year'], msg: 'Input should be less than or equal to 6' },
      ],
    })

    expect(error.code).toBe('validation_error')
    expect(error.message).toBe('String should have at least 8 characters')
    expect(error.fieldErrors).toEqual({
      new_password: 'String should have at least 8 characters',
      year: 'Input should be less than or equal to 6',
    })
    expect(error.retryable).toBe(false)
  })

  it("reads a BYTAN validation_error's details.field too", () => {
    const error = new ApiError(400, {
      error: {
        code: 'validation_error',
        message: 'Use an @sdu.edu.kz email address.',
        details: { field: 'email' },
      },
    })

    expect(error.fieldErrors).toEqual({ email: 'Use an @sdu.edu.kz email address.' })
  })

  it('names no field for any other error', () => {
    expect(new ApiError(500, undefined).fieldErrors).toEqual({})
  })
})
