import { useMutation } from 'convex/react'
import { useQuery } from 'convex-helpers/react/cache'
import { useEffect, useId, useState } from 'react'
import { api } from '../../convex/_generated/api'

/** Settings: "give a month, get a month", with the person's link and how their invites went. */
export function Invite() {
  const id = useId()
  const invites = useQuery(api.referrals.mine)
  const ensureCode = useMutation(api.referrals.ensureCode)
  const [copied, setCopied] = useState(false)
  const enabled = invites?.enabled
  const hasLink = Boolean(invites?.link)
  useEffect(() => {
    if (enabled && !hasLink) void ensureCode()
  }, [enabled, hasLink, ensureCode])
  if (!invites?.enabled) return null
  const copy = async () => {
    if (!invites.link) return
    try {
      await navigator.clipboard.writeText(invites.link)
    } catch {
      // Clipboard blocked: the field is selectable, so the link can still be copied by hand.
      return
    }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }
  const started = invites.joined + invites.subscribed + invites.earned
  return (
    <section className="app-section app-invite" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Give a month, get a month</h2>
      <p>
        Share your link. Friends who join through it get their first month of the paid plan free.
        When one pays for a month, you get a month free too, or two when they take a year.
      </p>
      <div className="app-invite-link">
        <input
          readOnly
          aria-label="Your invite link"
          value={invites.link ?? 'Making your link…'}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="app-gate-primary"
          disabled={!invites.link}
          onClick={() => void copy()}
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {copied ? 'Link copied' : ''}
      </span>
      {started ? (
        <dl className="app-invite-stats">
          <div>
            <dt>Joined</dt>
            <dd className="tabular">{started}</dd>
          </div>
          <div>
            <dt>In their free month</dt>
            <dd className="tabular">{invites.subscribed}</dd>
          </div>
          <div>
            <dt>Months you earned</dt>
            <dd className="tabular">{invites.monthsEarned}</dd>
          </div>
        </dl>
      ) : null}
      <p className="app-muted">
        On the paid plan, a free month moves your next renewal on. Without a plan, it adds a month
        of the plan’s runs and headline cards. Up to 12 months a year.
      </p>
    </section>
  )
}
