/**
 * Route path constants for redirects that more than one screen needs to agree on.
 *
 * Written once so login's success redirect uses `DEFAULT_AUTHENTICATED_PATH` rather than a
 * hardcoded `/courses`.
 */
export const LOGIN_PATH = '/login'

/** Query param `ProtectedRoute` writes and `LoginForm`/`LoginPage` read for the redirect-back target. */
export const NEXT_PARAM = 'next'

/**
 * Where a student lands after logging in, absent a `next` redirect target.
 *
 * Today the only authenticated route is `/courses` (see `routes/index.tsx`'s `/` redirect).
 * docs/design/auth-register-login.md §0 defines the login target as "the app's default
 * authenticated route" specifically so it is not hardcoded to `/courses` in perpetuity — BYTAN-13
 * should navigate here instead of writing `/courses` a second time.
 */
export const DEFAULT_AUTHENTICATED_PATH = '/courses'

/** The assistant owns the whole viewport, outside `AppLayout`'s navbar shell. */
export const ASSISTANT_PATH = '/assistant'

/**
 * Profile and account settings are one dialog over whatever screen is open, not routes of their
 * own: leaving `/assistant` unmounted the conversation and lost every answer in it. The open tab is
 * this search param, so a reload or shared link reopens it and Back closes it.
 *
 * The links are search-only (`?panel=…`), so they keep the current path — the account menu opens
 * the dialog over the assistant from the sidebar and over `/courses` from the navbar alike.
 */
export const ACCOUNT_PANEL_PARAM = 'panel'
export const PROFILE_PANEL_LINK = `?${ACCOUNT_PANEL_PARAM}=profile`
export const SETTINGS_PANEL_LINK = `?${ACCOUNT_PANEL_PARAM}=settings`

export const ADMIN_PATH = '/admin'

/** Query param `LoginPage` reads to say why the student is back on the login screen. */
export const REASON_PARAM = 'reason'
export const SDU_SESSION_EXPIRED_REASON = 'sdu_session_expired'

export const SDU_PLATFORM_START_PATH = '/api/v1/auth/sdu-platform/start'
