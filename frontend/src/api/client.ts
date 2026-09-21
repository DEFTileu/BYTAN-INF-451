/**
 * The one hand-written file in `src/api/`.
 *
 * Everything in `src/api/generated/` is produced from the backend's OpenAPI schema
 * (`npm run api:generate`) and must never be edited by hand — see `docs/api-contract.md`.
 */

import { client } from './generated/client.gen'

/** Vite only exposes `VITE_*` to the browser. Anything here is public — never put a secret in it. */
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? ''

client.setConfig({ baseUrl })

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

  /** Whether trying the same request again could plausibly succeed. Drives the retry affordance. */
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
 * Unwrap a generated client call into data-or-throw.
 *
 * The generated functions return `{ data, error, response }`. TanStack Query wants a promise that
 * resolves or rejects, so this is the single adapter between the two — written once rather than at
 * every call site.
 */
export async function unwrap<TData>(
  call: Promise<{ data?: TData; error?: unknown; response?: Response }>,
): Promise<TData> {
  const { data, error, response } = await call
  // A missing response means the request never completed — treat it as a server-side failure so
  // the caller still gets a retryable ApiError rather than `undefined`.
  const status = response?.status ?? 0
  if (error !== undefined || !response?.ok) {
    throw new ApiError(status || 500, error)
  }
  if (data === undefined) {
    throw new ApiError(status, undefined)
  }
  return data
}
