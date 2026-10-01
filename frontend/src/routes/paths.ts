/**
 * Route path constants for redirects that more than one screen needs to agree on.
 *
 * Written once so login's success redirect uses `DEFAULT_AUTHENTICATED_PATH` rather than
 * a hardcoded path.
 */
export const LOGIN_PATH = '/login'
export const REGISTER_PATH = '/register'

/** Query param `ProtectedRoute` writes and `LoginForm`/`LoginPage` read for the redirect-back target. */
export const NEXT_PARAM = 'next'

/** Where a student lands after logging in, absent a `next` redirect target: the assistant. */
export const DEFAULT_AUTHENTICATED_PATH = '/'

/**
 * Profile, account settings and the admin screen are one dialog over the assistant, not routes of
 * their own: leaving `/` unmounted the conversation and lost every answer in it. The open tab is
 * this search param, so a reload or shared link reopens it and Back closes it.
 *
 * The links are search-only (`?panel=…`), so they keep the current path and query.
 */
export const ACCOUNT_PANEL_PARAM = 'panel'

/** Query param `LoginPage` reads to say why the student is back on the login screen. */
export const REASON_PARAM = 'reason'
export const SDU_SESSION_EXPIRED_REASON = 'sdu_session_expired'

export const SDU_PLATFORM_START_PATH = '/api/v1/auth/sdu-platform/start'
