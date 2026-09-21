/**
 * The one hand-written file in `src/api/`. Everything in `src/api/generated/` is produced from the
 * backend's OpenAPI schema and must never be edited by hand — see `docs/api-contract.md`.
 */

import { client } from './generated/client.gen'

/** Vite only exposes `VITE_*` to the browser. Anything here is public. */
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? ''

/**
 * The session lives in an httpOnly cookie, and `fetch` defaults to `credentials: 'same-origin'`.
 * In production the app and the API are two origins (`bytan.javazhan.tech` and
 * `api-bytan.javazhan.tech`), so without this the cookie is never sent back and every request
 * after login is anonymous. Both hosts share the registrable domain, so the request stays
 * same-site and the cookie's `SameSite=Lax` still permits it.
 *
 * `include` is also correct for the development setup, where Vite proxies `/api` onto one origin.
 */
client.setConfig({ baseUrl, credentials: 'include' })

/** The error envelope every deliberate BYTAN error uses. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> }
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details: Record<string, unknown>

  constructor(status: number, body: unknown) {
    const parsed = isApiErrorBody(body) ? body.error : undefined
    super(parsed?.message ?? `Request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.code = parsed?.code ?? 'unknown_error'
    this.details = parsed?.details ?? {}
  }

  /** Whether retrying could plausibly succeed. Drives the retry affordance. */
  get retryable(): boolean {
    return this.status >= 500 || this.status === 429
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as ApiErrorBody).error?.code === 'string'
  )
}

/**
 * Unwrap a generated client call into data-or-throw: the single adapter between the generated
 * `{ data, error, response }` shape and what TanStack Query expects.
 */
export async function unwrap<TData>(
  call: Promise<{ data?: TData; error?: unknown; response?: Response }>,
): Promise<TData> {
  const { data, error, response } = await call
  // A missing response means the request never completed: surface a retryable ApiError.
  const status = response?.status ?? 0
  if (error !== undefined || !response?.ok) {
    throw new ApiError(status || 500, error)
  }
  if (data === undefined) {
    throw new ApiError(status, undefined)
  }
  return data
}
