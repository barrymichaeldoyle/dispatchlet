import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc } from './_generated/dataModel'
import { action, internalAction, internalMutation, internalQuery, query } from './_generated/server'
import { allowanceFor, hasLivePlan, planRunsPerMonth } from './lib/limits'
import { funnelEvent } from './funnel'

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

async function paddle<T>(method: string, path: string, body?: unknown): Promise<T> {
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
      const transaction: { id: string } = await paddle<{ id: string }>('POST', '/transactions', {
        items: [{ price_id: prices()[interval], quantity: 1 }],
        ...(customerId ? { customer_id: customerId } : {}),
        custom_data: { app: 'dispatchlet', userId },
        // The Paddle account's default checkout page is GrandPrixPicks'; Paddle's links for this
        // transaction come back to Dispatchlet's settings instead, which reopens the checkout.
        checkout: { url: `${process.env.SITE_URL ?? 'https://dispatchlet.com'}/app/settings` },
      })
      return { transactionId: transaction.id }
    } catch (error) {
      console.error('Paddle checkout failed', error)
      throw new ConvexError('Paddle did not answer. Try again in a minute.')
    }
  },
})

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

/** When an account is deleted, its subscription ends now, so it is never charged again. */
export const cancelForDeletedAccount = internalAction({
  args: { subscriptionId: v.string() },
  returns: v.null(),
  handler: async (_ctx, { subscriptionId }) => {
    if (!process.env.PADDLE_API_KEY) return null
    await paddle('POST', `/subscriptions/${subscriptionId}/cancel`, {
      effective_from: 'immediately',
    })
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
    user ??= await ctx.db
      .query('users')
      .withIndex('by_paddleCustomerId', (q) => q.eq('paddleCustomerId', s.customer_id))
      .first()
    if (!user) return 'ignored: no account'
    const eventAt = Date.parse(occurredAt)
    if (user.plan && user.plan.subscriptionId === s.id && user.plan.eventAt > eventAt)
      return 'ignored: older than the stored plan'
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
    const periodEnd = period
      ? Date.parse(period.ends_at)
      : s.status === 'canceled'
        ? Date.parse(s.canceled_at ?? occurredAt)
        : (user.plan?.periodEnd ?? eventAt)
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
    if (!wasLive && after && hasLivePlan(after)) await funnelEvent(ctx, 'subscribed', { interval })
    if (wasLive && after && !hasLivePlan(after)) await funnelEvent(ctx, 'plan_ended', { interval })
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
  const parts = Object.fromEntries(
    header.split(';').map((part) => {
      const [key, ...rest] = part.split('=')
      return [key?.trim(), rest.join('=')]
    }),
  )
  const ts = Number(parts.ts)
  const h1 = parts.h1
  if (!Number.isFinite(ts) || !h1 || Math.abs(now / 1000 - ts) > 300) return false
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${parts.ts}:${body}`))
  const expected = [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  if (expected.length !== h1.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ h1.charCodeAt(i)
  return diff === 0
}
