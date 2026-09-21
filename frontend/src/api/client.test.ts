import { describe, expect, it } from 'vitest'

import { ApiError, unwrap } from '@/api/client'

function response(status: number): Response {
  return new Response(null, { status })
}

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
