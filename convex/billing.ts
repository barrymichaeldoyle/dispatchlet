import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc } from './_generated/dataModel'
import { action, internalAction, internalMutation, internalQuery, query } from './_generated/server'
import { allowanceFor, hasLivePlan, planRunsPerMonth } from './lib/limits'
import { funnelEvent } from './funnel'
import { friendDiscount, onPlanStarted } from './referrals'

/**
 * The paid plan, sold through Paddle (merchant of record, so it handles tax and receipts).
 * Checkout is a Paddle transaction made here, so the account it is for cannot be changed in the
 * browser; Paddle's subscription webhooks then set `users.plan`. The Paddle account is shared
 * with GrandPrixPicks, so anything that is not one of this plan's prices is ignored.
 *
 * Settings (Convex env): PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_CLIENT_TOKEN,
 * PADDLE_PRICE_MONTHLY, PADDLE_PRICE_YEARLY. Without them billing is off and the app says so.
 */

const API = 'https://api.paddle.com'

type Interval = 'month' | 'year'

function prices(): Record<Interval, string | undefined> {
  return { month: process.env.PADDLE_PRICE_MONTHLY, year: process.env.PADDLE_PRICE_YEARLY }
}

export function billingEnabled(): boolean {
  const p = prices()
  return Boolean(process.env.PADDLE_API_KEY && process.env.PADDLE_CLIENT_TOKEN && p.month && p.year)
}

/** Which of this plan's intervals a Paddle price id is, or null for anyone else's price. */
export function intervalOf(priceId: string | undefined): Interval | null {
  const p = prices()
  if (priceId && priceId === p.month) return 'month'
  if (priceId && priceId === p.year) return 'year'
  return null
}

export async function paddle<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  })
  const json = (await response.json().catch(() => ({}))) as {
    data?: T
    error?: { code?: string; detail?: string }
  }
  if (!response.ok || !json.data) {
    const error = new Error(
      `Paddle ${method} ${path}: ${response.status} ${json.error?.code ?? ''}`,
    )
    Object.assign(error, { code: json.error?.code, detail: json.error?.detail })
    throw error
  }
  return json.data
}

/** What the browser needs to open Paddle's checkout, and the plan as the settings page shows it. */
export const config = query({
  args: {},
  returns: v.object({
    enabled: v.boolean(),
    clientToken: v.union(v.string(), v.null()),
    runsPerMonth: v.number(),
  }),
  handler: async () => ({
    enabled: billingEnabled(),
    clientToken: billingEnabled() ? (process.env.PADDLE_CLIENT_TOKEN ?? null) : null,
    runsPerMonth: planRunsPerMonth(),
  }),
})

export const myPlan = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      live: v.boolean(),
      status: v.string(),
      interval: v.union(v.literal('month'), v.literal('year')),
      renewsAt: v.union(v.number(), v.null()),
      endsAt: v.union(v.number(), v.null()),
      runsLeft: v.union(v.number(), v.null()),
      runsAllowed: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    const user = userId ? await ctx.db.get(userId) : null
    if (!user?.plan) return null
    const allowance = allowanceFor(user)
    return {
      live: hasLivePlan(user),
      status: user.plan.status,
      interval: user.plan.interval,
      renewsAt: user.plan.cancelAt || user.plan.status === 'canceled' ? null : user.plan.periodEnd,
      endsAt: user.plan.cancelAt ?? (user.plan.status === 'canceled' ? user.plan.periodEnd : null),
      runsLeft: allowance.plan ? allowance.runsLeft : null,
      runsAllowed: planRunsPerMonth(),
    }
  },
})

type BillingAccount = {
  email: string | null
  customerId: string | null
  subscriptionId: string | null
  live: boolean
}

export const billingAccount = internalQuery({
  args: { userId: v.id('users') },
  returns: v.union(
    v.null(),
    v.object({
      email: v.union(v.string(), v.null()),
      customerId: v.union(v.string(), v.null()),
      subscriptionId: v.union(v.string(), v.null()),
      live: v.boolean(),
    }),
  ),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId)
    if (!user) return null
    return {
      email: user.email ?? null,
      customerId: user.paddleCustomerId ?? null,
      subscriptionId: user.plan?.subscriptionId ?? null,
      live: hasLivePlan(user),
    }
  },
})

export const saveCustomer = internalMutation({
  args: { userId: v.id('users'), customerId: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, customerId }) => {
    await ctx.db.patch(userId, { paddleCustomerId: customerId })
    return null
  },
})

/** The Paddle customer for this email: the one made before, or a new one. */
async function customerFor(email: string): Promise<string> {
  try {
    const created = await paddle<{ id: string }>('POST', '/customers', { email })
    return created.id
  } catch (error) {
    const { code, detail } = error as { code?: string; detail?: string }
    // Paddle refuses a second customer with the same email and names the first in the detail.
    const existing = code === 'customer_already_exists' ? /ctm_[a-z0-9]+/.exec(detail ?? '') : null
    if (existing) return existing[0]
    throw error
  }
}

/** Makes the Paddle transaction the browser's checkout opens, for the signed-in account. */
export const startCheckout = action({
  args: { interval: v.union(v.literal('month'), v.literal('year')) },
  returns: v.object({ transactionId: v.string() }),
  handler: async (ctx, { interval }): Promise<{ transactionId: string }> => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Sign in first.')
    if (!billingEnabled()) throw new ConvexError('Subscriptions are not open yet.')
    const account: BillingAccount | null = await ctx.runQuery(internal.billing.billingAccount, {
      userId,
    })
    if (!account) throw new ConvexError('Sign in first.')
    if (account.live) throw new ConvexError('You already have a plan. Manage it in settings.')
    try {
      let customerId: string | null = account.customerId
      if (!customerId && account.email) {
        customerId = await customerFor(account.email)
        await ctx.runMutation(internal.billing.saveCustomer, { userId, customerId })
      }
      if (customerId && (await hasOpenSubscription(customerId)))
        throw new ConvexError(
          'You already have a plan, or one waiting on a payment. Manage it in settings.',
        )
      // A friend invited by someone gets their first month free.
      const discountId = (await ctx.runQuery(internal.referrals.offerFor, { userId }))
        ? friendDiscount(interval)
        : null
      const transaction: { id: string } = await paddle<{ id: string }>('POST', '/transactions', {
        items: [{ price_id: prices()[interval], quantity: 1 }],
        ...(discountId ? { discount_id: discountId } : {}),
        ...(customerId ? { customer_id: customerId } : {}),
        custom_data: { app: 'dispatchlet', userId },
        // The Paddle account's default checkout page is GrandPrixPicks'; Paddle's links for this
        // transaction come back to Dispatchlet's settings instead, which reopens the checkout.
        checkout: { url: `${process.env.SITE_URL ?? 'https://dispatchlet.com'}/app/settings` },
      })
      return { transactionId: transaction.id }
    } catch (error) {
      if (error instanceof ConvexError) throw error
      console.error('Paddle checkout failed', error)
      throw new ConvexError('Paddle did not answer. Try again in a minute.')
    }
  },
})

/**
 * Whether this Paddle customer already has a Dispatchlet subscription that is not over, so a
 * second checkout (another tab, a click before the webhook lands, a paused plan) cannot charge
 * twice.
 */
async function hasOpenSubscription(customerId: string): Promise<boolean> {
  const subscriptions = await paddle<PaddleSubscription[]>(
    'GET',
    `/subscriptions?customer_id=${customerId}&status=active,trialing,past_due,paused&per_page=50`,
  )
  return subscriptions.some((s) => s.items?.some((item) => intervalOf(item.price?.id) !== null))
}

/** A link to Paddle's customer portal: change card, switch plan, cancel, download invoices. */
export const portalUrl = action({
  args: {},
  returns: v.string(),
  handler: async (ctx): Promise<string> => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Sign in first.')
    const account: BillingAccount | null = await ctx.runQuery(internal.billing.billingAccount, {
      userId,
    })
    if (!account?.customerId) throw new ConvexError('There is no plan on this account yet.')
    try {
      const session: { urls: { general: { overview: string } } } = await paddle<{
        urls: { general: { overview: string } }
      }>(
        'POST',
        `/customers/${account.customerId}/portal-sessions`,
        account.subscriptionId ? { subscription_ids: [account.subscriptionId] } : {},
      )
      return session.urls.general.overview
    } catch (error) {
      console.error('Paddle portal failed', error)
      throw new ConvexError('Paddle did not answer. Try again in a minute.')
    }
  },
})

/** Minutes between tries to cancel a deleted account's subscription. */
const CANCEL_RETRY_MINUTES = [1, 5, 30, 120, 720]

/**
 * When an account is deleted, its subscription ends now, so it is never charged again. The
 * account is already gone, so the person cannot stop it themselves: a failed try is retried, and
 * if every try fails the owner is emailed the subscription to cancel by hand.
 */
export const cancelForDeletedAccount = internalAction({
  args: { subscriptionId: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, { subscriptionId, attempt = 0 }) => {
    if (!process.env.PADDLE_API_KEY) return null
    try {
      await paddle('POST', `/subscriptions/${subscriptionId}/cancel`, {
        effective_from: 'immediately',
      })
    } catch (error) {
      // Already cancelled in Paddle: nothing left to stop.
      if (/cancel/i.test((error as { code?: string }).code ?? '')) return null
      const wait = CANCEL_RETRY_MINUTES[attempt]
      if (wait !== undefined) {
        await ctx.scheduler.runAfter(wait * 60_000, internal.billing.cancelForDeletedAccount, {
          subscriptionId,
          attempt: attempt + 1,
        })
      } else {
        await ctx.runAction(internal.email.sendOwnerNote, {
          subject: 'Cancel a deleted account’s Paddle subscription',
          body: `An account was deleted but its Paddle subscription ${subscriptionId} could not be cancelled after ${attempt + 1} tries (${String(error)}). Cancel it in Paddle so the person is not charged again.`,
        })
      }
    }
    return null
  },
})

/** The parts of Paddle's subscription entity this reads. */
export type PaddleSubscription = {
  id: string
  status: string
  customer_id: string
  custom_data?: { app?: string; userId?: string } | null
  items?: { price?: { id?: string } }[]
  current_billing_period?: { starts_at: string; ends_at: string } | null
  next_billed_at?: string | null
  scheduled_change?: { action: string; effective_at: string } | null
  canceled_at?: string | null
}

/** Applies one subscription webhook. Returns what it did, for the log and the tests. */
export const applySubscription = internalMutation({
  args: { occurredAt: v.string(), subscription: v.any() },
  returns: v.string(),
  handler: async (ctx, { occurredAt, subscription }) => {
    const s = subscription as PaddleSubscription
    const interval = intervalOf(s.items?.[0]?.price?.id)
    if (!interval) return 'ignored: not a Dispatchlet price'
    let user: Doc<'users'> | null = null
    const claimed = s.custom_data?.userId
    const claimedId = claimed ? ctx.db.normalizeId('users', claimed) : null
    if (claimedId) user = await ctx.db.get(claimedId)
    // Bought by an account that has since been deleted: never hand it to whoever has the email now.
    if (claimed && !user) return 'ignored: the account it was bought for is gone'
    user ??= await ctx.db
      .query('users')
      .withIndex('by_paddleCustomerId', (q) => q.eq('paddleCustomerId', s.customer_id))
      .first()
    if (!user) return 'ignored: no account'
    const eventAt = Date.parse(occurredAt)
    // Paddle retries and may deliver out of order: an event older than the stored one, from this
    // subscription or an earlier one, is stale.
    if (user.plan && user.plan.eventAt > eventAt) return 'ignored: older than the stored plan'
    // A different, older subscription ending must not end the newer one.
    if (
      user.plan &&
      user.plan.subscriptionId !== s.id &&
      hasLivePlan(user) &&
      s.status === 'canceled'
    )
      return 'ignored: not the current subscription'
    const period = s.current_billing_period
    const periodStart = period ? Date.parse(period.starts_at) : (user.plan?.periodStart ?? eventAt)
    const billedEnd = period
      ? Date.parse(period.ends_at)
      : s.status === 'canceled'
        ? Date.parse(s.canceled_at ?? occurredAt)
        : (user.plan?.periodEnd ?? eventAt)
    // A renewal moved on (a referral month) may show only in next_billed_at: the plan runs until
    // then either way.
    const nextBilled = s.status === 'canceled' ? NaN : Date.parse(s.next_billed_at ?? '')
    const periodEnd = Number.isFinite(nextBilled) ? Math.max(billedEnd, nextBilled) : billedEnd
    const cancelAt =
      s.scheduled_change?.action === 'cancel'
        ? Date.parse(s.scheduled_change.effective_at)
        : undefined
    const wasLive = hasLivePlan(user)
    await ctx.db.patch(user._id, {
      paddleCustomerId: s.customer_id,
      plan: {
        subscriptionId: s.id,
        status: s.status,
        interval,
        periodStart,
        periodEnd,
        cancelAt,
        eventAt,
      },
    })
    const after = await ctx.db.get(user._id)
    if (!wasLive && after && hasLivePlan(after)) {
      await funnelEvent(ctx, 'subscribed', { interval }, user._id)
      await onPlanStarted(ctx, user._id, interval)
    }
    if (wasLive && after && !hasLivePlan(after))
      await funnelEvent(ctx, 'plan_ended', { interval }, user._id)
    return `applied: ${s.status}`
  },
})

const encoder = new TextEncoder()

/**
 * Checks Paddle's `Paddle-Signature: ts=…;h1=…` header: an HMAC-SHA256 of `ts:body` with the
 * destination's secret, no older than five minutes.
 */
export async function verifyPaddleSignature(
  header: string | null,
  body: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  if (!header) return false
  const parts = header.split(';').map((part) => {
    const [key, ...rest] = part.split('=')
    return [key?.trim() ?? '', rest.join('=')] as const
  })
  const tsText = parts.find(([key]) => key === 'ts')?.[1] ?? ''
  const ts = Number(tsText)
  // Several h1 values while Paddle rotates the secret: any one of them may match.
  const signatures = parts.filter(([key]) => key === 'h1').map(([, value]) => value)
  if (!tsText || !Number.isFinite(ts) || !signatures.length || Math.abs(now / 1000 - ts) > 300)
    return false
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${tsText}:${body}`))
  const expected = [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return signatures.some((h1) => {
    if (expected.length !== h1.length) return false
    let diff = 0
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ h1.charCodeAt(i)
    return diff === 0
  })
}
