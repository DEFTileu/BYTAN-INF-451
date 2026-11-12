export const DEFAULT_AUTHENTICATED_PATH = '/'
export const LOGIN_PATH = '/login'
export const REGISTER_PATH = '/register'
export const chatPath = (id: string) => `/${id}`
/** Chat ids are UUIDs written as 32 hex digits (uuid4().hex on the server). */
export const isChatId = (value: string | undefined): value is string =>
  !!value && /^[0-9a-f]{32}$/.test(value)
