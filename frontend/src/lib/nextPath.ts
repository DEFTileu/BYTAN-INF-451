import { DEFAULT_AUTHENTICATED_PATH } from '@/routes/paths'

/**
 * Guards the `?next=` redirect-back target against an open redirect.
 *
 * Only a same-origin, relative path is safe: `/assistant`, yes; `https://evil.example`, no; and
 * `//evil.example` is rejected too — a browser treats a leading `//` as protocol-relative, i.e.
 * still an absolute URL to another origin.
 */
export function isSafeNextPath(value: string): boolean {
  if (!value.startsWith('/')) return false
  if (value.startsWith('//')) return false
  if (value.startsWith('/\\')) return false
  return true
}

/** Resolves a raw `next` query value to a safe redirect target, falling back when absent or unsafe. */
export function resolveNextPath(rawNext: string | null): string {
  if (!rawNext) return DEFAULT_AUTHENTICATED_PATH
  return isSafeNextPath(rawNext) ? rawNext : DEFAULT_AUTHENTICATED_PATH
}
