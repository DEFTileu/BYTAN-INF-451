/**
 * A one-shot sign-in notice ("sdu" or "sdu_expired") carried in a short cookie instead of the URL.
 * The server sets it after a failed SDU sign-in; the client sets it when an SDU session ends.
 */
const NAME = 'bytan_notice'

export type Notice = 'sdu' | 'sdu_expired'

export function setNotice(notice: Notice) {
  document.cookie = `${NAME}=${notice}; path=/; max-age=120; samesite=lax`
}

export function readNotice(): Notice | null {
  const value = document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${NAME}=`))
    ?.slice(NAME.length + 1)
  return value === 'sdu' || value === 'sdu_expired' ? value : null
}

export function clearNotice() {
  document.cookie = `${NAME}=; path=/; max-age=0; samesite=lax`
}
