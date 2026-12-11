/**
 * The invite code a visitor arrived with (dispatchlet.com/?ref=CODE), kept in this browser for
 * 30 days so it survives the trip through Buffer's sign-in. Signing in claims it once.
 */

const KEY = 'dispatchlet:ref'
const KEEP_MS = 30 * 86_400_000
const CODE = /^[a-z0-9]{4,16}$/

/** Saves `?ref=` from the address and takes it out of the address bar. First link wins. */
export function rememberReferral() {
  try {
    const url = new URL(window.location.href)
    const code = url.searchParams.get('ref')?.trim().toLowerCase()
    if (code === undefined) return
    url.searchParams.delete('ref')
    window.history.replaceState(window.history.state, '', url)
    if (!code || !CODE.test(code) || pendingReferral()) return
    window.localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }))
  } catch {
    // Private mode or storage off: the invite is simply not kept.
  }
}

/** The saved code, if it is still fresh. */
export function pendingReferral(): string | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as {
      code?: string
      at?: number
    } | null
    if (!saved?.code || !saved.at || Date.now() - saved.at > KEEP_MS) return null
    return saved.code
  } catch {
    return null
  }
}

export function forgetReferral() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Nothing to forget.
  }
}
