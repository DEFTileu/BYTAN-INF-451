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

/** Absolute URL on the API origin, for browser navigations the fetch client cannot perform. */
export function apiUrl(path: string): string {
  return `${baseUrl}${path}`
}

/** The error envelope every deliberate BYTAN error uses. */
export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> }
}

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details: Record<string, unknown>

  constructor(status: number, body: unknown) {
    const parsed = isApiErrorBody(body)
      ? body.error
      : isRequestValidationBody(body)
        ? fromRequestValidation(body)
        : undefined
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

  /**
   * The request fields the server named, with its message for each — the one place a caller
   * learns which field a `validation_error` is about, whichever of the two shapes it came in:
   * a BYTAN envelope with `details.field`, or FastAPI's own 422 (normalized into `details.fields`
   * by the constructor). Empty when the server named no field.
   */
  get fieldErrors(): Record<string, string> {
    if (this.code !== 'validation_error') return {}
    const fields = this.details.fields
    if (typeof fields === 'object' && fields !== null) {
      return Object.fromEntries(
        Object.entries(fields).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    }
    return typeof this.details.field === 'string' ? { [this.details.field]: this.message } : {}
  }
}

/**
 * FastAPI's request-validation 422 (`{detail: [{loc, msg}]}`) — what a Pydantic constraint on a
 * request body produces. It is not the BYTAN envelope, and without this every such error reached
 * the UI as "Request failed with status 422" with no field attached.
 */
interface RequestValidationBody {
  detail: Array<{ loc?: unknown[]; msg?: unknown }>
}

function isRequestValidationBody(value: unknown): value is RequestValidationBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as RequestValidationBody).detail)
  )
}

/** First message per field, keyed by the last `loc` segment (`["body", "new_password"]`). */
function fromRequestValidation(body: RequestValidationBody): ApiErrorBody['error'] {
  const fields: Record<string, string> = {}
  for (const item of body.detail) {
    const field = item.loc?.[item.loc.length - 1]
    if (typeof field === 'string' && typeof item.msg === 'string' && !(field in fields)) {
      fields[field] = item.msg
    }
  }
  const first = body.detail.find((item) => typeof item.msg === 'string')?.msg
  return {
    code: 'validation_error',
    message: typeof first === 'string' ? first : 'Check the highlighted fields.',
    details: { fields },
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
