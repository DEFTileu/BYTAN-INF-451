/**
 * Route path constants for redirects that more than one screen needs to agree on.
 *
 * Written once so BYTAN-13 (login) plugs in cleanly: register's success redirect and login's
 * "New to BYTAN?" link both point at `LOGIN_PATH`, and login's own success redirect should use
 * `DEFAULT_AUTHENTICATED_PATH` rather than a hardcoded `/courses`.
 */
export const REGISTER_PATH = '/register'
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

/**
 * The surfaces that own the whole viewport, outside `AppLayout`'s navbar shell.
 *
 * The assistant's sidebar links to the profile and the profile links back, so both need a name
 * neither screen hardcodes — that pair is the profile's only way in and out today
 * (docs/design/student-profile.md).
 */
export const ASSISTANT_PATH = '/assistant'
export const PROFILE_PATH = '/profile'

/**
 * Account settings (docs/design/account-settings.md) — the profile's sibling workspace surface. The
 * account menu's `Settings` item and the route both need it, and neither should hardcode it.
 */
export const SETTINGS_PATH = '/settings'
