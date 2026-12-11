import { useAction } from 'convex/react'
import { useQuery } from 'convex-helpers/react/cache'
import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../../convex/_generated/api'
import { errorText } from '../lib/format'
import { track } from '../integrations/posthog/track'
import { BusyLabel } from './busy-label'

const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** Paddle.js loads only when someone opens checkout, so no other page pays for it. */
async function openCheckout(clientToken: string, transactionId: string) {
  const { initializePaddle } = await import('@paddle/paddle-js')
  const paddle = await initializePaddle({ environment: 'production', token: clientToken })
  if (!paddle) throw new Error('Paddle checkout did not load. Check that nothing is blocking it.')
  paddle.Checkout.open({
    transactionId,
    settings: {
      displayMode: 'overlay',
      successUrl: `${window.location.origin}/app/settings?subscribed=1#plan`,
    },
  })
}

/** The paid plan: subscribe through Paddle, or manage it in Paddle's customer portal. */
export function Plan() {
  const id = useId()
  const config = useQuery(api.billing.config)
  const plan = useQuery(api.billing.myPlan)
  const offer = useQuery(api.referrals.friendOffer)
  const startCheckout = useAction(api.billing.startCheckout)
  const portalUrl = useAction(api.billing.portalUrl)
  const [busy, setBusy] = useState<'month' | 'year' | 'portal' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const justSubscribed =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('subscribed')
  // Paddle's own links (from its emails, or a checkout reopened later) land here as ?_ptxn=.
  const reopened = useRef(false)
  const clientToken = config?.clientToken
  // Never reopen an old checkout once a plan is on: that would start a second subscription.
  const canReopen = plan !== undefined && !plan?.live
  useEffect(() => {
    const transactionId = new URLSearchParams(window.location.search).get('_ptxn')
    if (!clientToken || !canReopen || !transactionId || reopened.current) return
    reopened.current = true
    openCheckout(clientToken, transactionId).catch((reason: unknown) =>
      setError(errorText(reason, 'Checkout did not open. Try again.')),
    )
  }, [clientToken, canReopen])
  if (!config || plan === undefined) return null

  const subscribe = (interval: 'month' | 'year') => {
    if (!config.clientToken) return
    setBusy(interval)
    setError(null)
    track('checkout_started', { interval })
    startCheckout({ interval })
      .then(async ({ transactionId }) => {
        await openCheckout(config.clientToken!, transactionId)
        track('checkout_opened', { interval })
      })
      .catch((reason: unknown) => {
        track('checkout_failed', { interval })
        setError(errorText(reason, 'Checkout did not open. Try again.'))
      })
      .finally(() => setBusy(null))
  }
  const manage = () => {
    setBusy('portal')
    setError(null)
    portalUrl()
      .then((url) => window.location.assign(url))
      .catch((reason: unknown) => {
        setError(errorText(reason, 'Paddle did not answer. Try again.'))
        setBusy(null)
      })
  }

  return (
    <section className="app-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Plan</h2>
      {plan?.live ? (
        <>
          <p>
            Dispatchlet, {plan.interval === 'year' ? '$120 a year' : '$12 a month'}.{' '}
            {plan.runsLeft !== null
              ? `${plan.runsLeft} of ${plan.runsAllowed} runs left this month.`
              : ''}
          </p>
          <p className="app-muted">
            {plan.endsAt
              ? `Cancelled: it ends on ${day(plan.endsAt)} and will not renew.`
              : plan.status === 'past_due'
                ? 'The last payment did not go through. Paddle will try again; check your card.'
                : plan.renewsAt
                  ? `Renews on ${day(plan.renewsAt)}.`
                  : ''}
          </p>
          <div className="app-field">
            <button
              type="button"
              className="app-gate-secondary"
              disabled={busy !== null}
              onClick={manage}
            >
              <BusyLabel busy={busy === 'portal'} idle="Manage billing" working="Opening" />
            </button>
          </div>
        </>
      ) : justSubscribed ? (
        <p role="status">
          Thanks. Your plan starts as soon as Paddle confirms the payment, usually within a minute.
          If it has not started in ten minutes, email{' '}
          <a href="mailto:barry@dispatchlet.com">barry@dispatchlet.com</a> and it will be sorted.
        </p>
      ) : config.enabled ? (
        <>
          {offer ? (
            <p className="app-plan-offer" role="note">
              {offer.referrerName ? `${offer.referrerName} invited you, so your` : 'Your'} first
              month is free: nothing to pay today on the monthly plan, or $12 off a year.
            </p>
          ) : null}
          <p>
            {config.runsPerMonth} runs a month on Dispatchlet’s key: enough for two automations
            running every day. $12 a month, or $120 a year (two months free). Cancel any time.
          </p>
          <div className="app-field">
            <button
              type="button"
              className="app-gate-primary"
              disabled={busy !== null}
              onClick={() => subscribe('month')}
            >
              <BusyLabel
                busy={busy === 'month'}
                idle={offer ? 'First month free, then $12' : '$12 a month'}
                working="Opening"
              />
            </button>
            <button
              type="button"
              className="app-gate-secondary"
              disabled={busy !== null}
              onClick={() => subscribe('year')}
            >
              <BusyLabel
                busy={busy === 'year'}
                idle={offer ? '$108 for the first year' : '$120 a year'}
                working="Opening"
              />
            </button>
          </div>
          <p className="app-muted">
            Payments are handled by Paddle, which issues the receipt and adds any sales tax.
          </p>
        </>
      ) : (
        <p className="app-muted">Paid plans are not open yet.</p>
      )}
      {error ? (
        <p className="app-connection-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
