import { useEffect, useState } from 'react'
import { pendingReferral } from '../lib/referral'

const INVITE_URL = (import.meta.env.VITE_CONVEX_URL as string | undefined)
  ?.replace(/\.convex\.cloud\/?$/, '.convex.site')
  .concat('/invite')

/**
 * For a visitor who came through someone's invite link: says the first month is free, and whose
 * invite it is. Shown only for a code Dispatchlet knows, while the program is on.
 */
export function InviteBanner() {
  const [invite, setInvite] = useState<{ name: string | null } | null>(null)
  useEffect(() => {
    // The link's ?ref=, or one kept from an earlier visit (the root takes it out of the address).
    const code =
      new URLSearchParams(window.location.search).get('ref')?.trim().toLowerCase() ||
      pendingReferral()
    if (!code || !INVITE_URL) return
    const controller = new AbortController()
    fetch(`${INVITE_URL}?code=${encodeURIComponent(code)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { name: string | null } | null) => setInvite(body))
      .catch(() => {
        // No banner: the free month still applies at checkout once they sign in.
      })
    return () => controller.abort()
  }, [])
  if (!invite) return null
  return (
    <p className="invite-banner" role="status">
      <strong>{invite.name ? `${invite.name} invited you.` : 'You were invited.'}</strong> Your
      first month of the paid plan is free when you sign up.
    </p>
  )
}
