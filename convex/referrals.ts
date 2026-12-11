import { getAuthUserId } from '@convex-dev/auth/server'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server'
import { viewerId } from './automations'
import { billingEnabled, paddle } from './billing'
import { funnelEvent } from './funnel'
import { addMonths, hasLivePlan, planRunsPerMonth } from './lib/limits'

/**
 * "Give a month, get a month". Everyone has an invite link, dispatchlet.com/?ref=CODE. A friend
 * who joins through it gets their first month free: a Paddle discount on their first checkout
 * (100% off a month, or a month's worth off a year). The referrer earns a month once the friend
 * has paid for one, two for a yearly friend, up to 12 a year: a referrer on the paid plan has
 * their next renewal moved on in Paddle; anyone else gets the plan's runs and headline cards.
 *
 * Settings (Convex env): PADDLE_REFERRAL_DISCOUNT_MONTHLY and PADDLE_REFERRAL_DISCOUNT_YEARLY,
 * Paddle discount ids restricted to this plan's prices and not recurring. Without them the
 * program is off and nothing offers it.
 */

/*
 * Keep the names: referrals:check and referrals:reward are scheduled by name up to a month
 * ahead, and a job whose function was renamed or moved fails without a word. Rename one only
 * with a shim under the old name until the last job scheduled before the rename has run.
 * referrals.test.ts fails if either name moves.
 */
const DAY_MS = 86_400_000
/** A friend may join through a link only while their account is this new. */
const CLAIM_WINDOW_MS = 14 * DAY_MS
/** When to look for the paid month after a friend subscribes, and again for a late renewal. */
const FIRST_CHECK_MS = 31 * DAY_MS
const RECHECK_MS = 3 * DAY_MS
const MAX_CHECKS = 4
/**
 * A renewal that failed is still retried by Paddle (past_due) after the four checks above, about
 * ten days in. One last look about three weeks after the renewal counts a friend who pays late.
 */
const LATE_CHECK_MS = 12 * DAY_MS
/** The most months one person earns in a year. */
export const MAX_MONTHS_A_YEAR = 12

export function referralsEnabled(): boolean {
  return Boolean(
    billingEnabled() &&
    process.env.PADDLE_REFERRAL_DISCOUNT_MONTHLY &&
    process.env.PADDLE_REFERRAL_DISCOUNT_YEARLY,
  )
}

/** The Paddle discount for a referred friend's first checkout, or null when the program is off. */
export function friendDiscount(interval: 'month' | 'year'): string | null {
  if (!referralsEnabled()) return null
  return (
    (interval === 'month'
      ? process.env.PADDLE_REFERRAL_DISCOUNT_MONTHLY
      : process.env.PADDLE_REFERRAL_DISCOUNT_YEARLY) ?? null
  )
}

// No 0/O, 1/I/L: a code read aloud or typed from a screenshot still works.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const CODE = /^[a-z0-9]{4,16}$/

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')
}

function inviteLink(code: string): string {
  return `${process.env.SITE_URL ?? 'https://dispatchlet.com'}/?ref=${code}`
}

const firstName = (user: Doc<'users'> | null) => user?.name?.trim().split(/\s+/)[0] || null

/** The person's invite link, made the first time they look. */
export const ensureCode = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const userId = await viewerId(ctx)
    const user = await ctx.db.get(userId)
    if (user?.referralCode) return user.referralCode
    for (;;) {
      const code = newCode()
      const taken = await ctx.db
        .query('users')
        .withIndex('by_referralCode', (q) => q.eq('referralCode', code))
        .first()
      if (taken) continue
      await ctx.db.patch(userId, { referralCode: code })
      return code
    }
  },
})

/** The first name behind an invite code, or null for an unknown code or while the program is off. */
export const inviter = internalQuery({
  args: { code: v.string() },
  returns: v.union(v.null(), v.object({ name: v.union(v.string(), v.null()) })),
  handler: async (ctx, { code }) => {
    const wanted = code.trim().toLowerCase()
    if (!referralsEnabled() || !CODE.test(wanted)) return null
    const referrer = await ctx.db
      .query('users')
      .withIndex('by_referralCode', (q) => q.eq('referralCode', wanted))
      .first()
    return referrer ? { name: firstName(referrer) } : null
  },
})

/** The invite section: the link, and how the person's invites are going. */
export const mine = query({
  args: {},
  returns: v.object({
    enabled: v.boolean(),
    link: v.union(v.string(), v.null()),
    joined: v.number(),
    subscribed: v.number(),
    earned: v.number(),
    monthsEarned: v.number(),
  }),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    const user = userId ? await ctx.db.get(userId) : null
    const empty = { joined: 0, subscribed: 0, earned: 0, monthsEarned: 0 }
    if (!user) return { enabled: false, link: null, ...empty }
    const rows = await ctx.db
      .query('referrals')
      .withIndex('by_referrer', (q) => q.eq('referrerId', user._id))
      .take(500)
    const count = (status: Doc<'referrals'>['status']) =>
      rows.filter((r) => r.status === status).length
    return {
      enabled: referralsEnabled(),
      link: user.referralCode ? inviteLink(user.referralCode) : null,
      joined: count('joined'),
      subscribed: count('subscribed'),
      earned: count('earned'),
      monthsEarned: rows.reduce((sum, r) => sum + (r.status === 'earned' ? (r.months ?? 0) : 0), 0),
    }
  },
})

/**
 * Links a new account to the invite it came through. Quietly does nothing for an account that
 * is not new, already has a plan or an invite, or for the person's own link.
 */
export const claim = mutation({
  args: { code: v.string() },
  returns: v.union(
    v.literal('claimed'),
    v.literal('already'),
    v.literal('own'),
    v.literal('unknown'),
    v.literal('not-new'),
  ),
  handler: async (ctx, { code }) => {
    const userId = await viewerId(ctx)
    const wanted = code.trim().toLowerCase()
    if (!CODE.test(wanted)) return 'unknown'
    const existing = await ctx.db
      .query('referrals')
      .withIndex('by_friend', (q) => q.eq('friendId', userId))
      .first()
    if (existing) return 'already'
    const referrer = await ctx.db
      .query('users')
      .withIndex('by_referralCode', (q) => q.eq('referralCode', wanted))
      .first()
    if (!referrer) return 'unknown'
    if (referrer._id === userId) return 'own'
    const user = await ctx.db.get(userId)
    if (!user || user.plan || Date.now() - user._creationTime > CLAIM_WINDOW_MS) return 'not-new'
    await ctx.db.insert('referrals', {
      referrerId: referrer._id,
      friendId: userId,
      status: 'joined',
      createdAt: Date.now(),
    })
    await funnelEvent(ctx, 'referral_joined', {}, userId)
    return 'claimed'
  },
})

/** For the plan section: whether this account's first month is free, and whose invite it was. */
export const friendOffer = query({
  args: {},
  returns: v.union(v.null(), v.object({ referrerName: v.union(v.string(), v.null()) })),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId || !referralsEnabled()) return null
    const row = await joinedReferral(ctx, userId)
    if (!row) return null
    const user = await ctx.db.get(userId)
    if (user?.plan) return null
    return { referrerName: firstName(await ctx.db.get(row.referrerId)) }
  },
})

async function joinedReferral(ctx: { db: QueryCtx['db'] }, friendId: Id<'users'>) {
  const row = await ctx.db
    .query('referrals')
    .withIndex('by_friend', (q) => q.eq('friendId', friendId))
    .first()
  return row?.status === 'joined' ? row : null
}

/** Whether checkout should carry the friend's free month. */
export const offerFor = internalQuery({
  args: { userId: v.id('users') },
  returns: v.boolean(),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId)
    return Boolean(user && !user.plan && (await joinedReferral(ctx, userId)))
  },
})

/**
 * Called by the subscription webhook when a plan first goes live. A referred friend's month
 * starts: the referrer is told, and the paid month is looked for a month on.
 */
export async function onPlanStarted(
  ctx: MutationCtx,
  friendId: Id<'users'>,
  interval: 'month' | 'year',
) {
  const row = await joinedReferral(ctx, friendId)
  if (!row) return
  const now = Date.now()
  await ctx.db.patch(row._id, { status: 'subscribed', interval, subscribedAt: now })
  await ctx.scheduler.runAfter(FIRST_CHECK_MS, internal.referrals.check, { referralId: row._id })
  await ctx.scheduler.runAfter(0, internal.email.sendReferralStarted, {
    referrerId: row.referrerId,
    friendName: firstName(await ctx.db.get(friendId)),
    months: interval === 'year' ? 2 : 1,
  })
}

/**
 * A month after the friend subscribed: have they paid for a month? A monthly plan must have
 * renewed (a new billing period, active); a yearly one, paid up front, must still be on.
 */
export const check = internalMutation({
  args: { referralId: v.id('referrals') },
  returns: v.string(),
  handler: async (ctx, { referralId }) => {
    const row = await ctx.db.get(referralId)
    if (!row || row.status !== 'subscribed' || !row.subscribedAt) return 'skipped'
    const friend = await ctx.db.get(row.friendId)
    const referrer = await ctx.db.get(row.referrerId)
    if (!friend || !referrer) {
      await ctx.db.patch(row._id, { status: 'lapsed', note: 'An account was deleted.' })
      return 'lapsed: account gone'
    }
    const plan = friend.plan
    const paid =
      plan &&
      hasLivePlan(friend) &&
      plan.status === 'active' &&
      (plan.interval === 'year' || plan.periodStart > row.subscribedAt + 20 * DAY_MS)
    if (!paid) {
      const checks = (row.checks ?? 0) + 1
      if (plan && hasLivePlan(friend) && checks < MAX_CHECKS) {
        await ctx.db.patch(row._id, { checks })
        await ctx.scheduler.runAfter(RECHECK_MS, internal.referrals.check, { referralId })
        return 'waiting'
      }
      if (plan?.status === 'past_due' && checks === MAX_CHECKS) {
        await ctx.db.patch(row._id, { checks })
        await ctx.scheduler.runAfter(LATE_CHECK_MS, internal.referrals.check, { referralId })
        return 'waiting: past due'
      }
      await ctx.db.patch(row._id, {
        status: 'lapsed',
        checks,
        note: 'The plan ended before a paid month.',
      })
      return 'lapsed: not paid'
    }
    // The same Paddle customer on both sides is one person inviting themselves.
    if (friend.paddleCustomerId && friend.paddleCustomerId === referrer.paddleCustomerId) {
      await ctx.db.patch(row._id, { status: 'lapsed', note: 'Same Paddle customer.' })
      return 'lapsed: same customer'
    }
    const now = Date.now()
    const earnedThisYear = (
      await ctx.db
        .query('referrals')
        .withIndex('by_referrer', (q) => q.eq('referrerId', referrer._id))
        .take(500)
    )
      .filter((r) => r.status === 'earned' && (r.earnedAt ?? 0) > now - 365 * DAY_MS)
      .reduce((sum, r) => sum + (r.months ?? 0), 0)
    const months = Math.min(
      plan.interval === 'year' ? 2 : 1,
      Math.max(0, MAX_MONTHS_A_YEAR - earnedThisYear),
    )
    if (!months) {
      await ctx.db.patch(row._id, { status: 'lapsed', note: 'The 12 months a year are used.' })
      return 'lapsed: cap'
    }
    await ctx.db.patch(row._id, { status: 'earned', months, earnedAt: now })
    await funnelEvent(ctx, 'referral_earned', { months }, friend._id)
    await ctx.scheduler.runAfter(0, internal.referrals.reward, { referralId })
    return `earned: ${months}`
  },
})

export const rewardState = internalQuery({
  args: { referralId: v.id('referrals') },
  handler: async (ctx, { referralId }) => {
    const row = await ctx.db.get(referralId)
    const referrer = row ? await ctx.db.get(row.referrerId) : null
    if (!row || row.status !== 'earned' || row.reward || !referrer) return null
    const subscriptionId =
      referrer.plan &&
      hasLivePlan(referrer) &&
      ['active', 'trialing'].includes(referrer.plan.status) &&
      !referrer.plan.cancelAt
        ? referrer.plan.subscriptionId
        : null
    return {
      months: row.months ?? 1,
      referrerId: referrer._id,
      email: referrer.email ?? null,
      subscriptionId,
    }
  },
})

/** The parts of a Paddle subscription (or its update preview) that moving a renewal reads. */
type RenewalPreview = {
  next_billed_at?: string | null
  current_billing_period?: { starts_at: string; ends_at: string } | null
  immediate_transaction?: unknown
  update_summary?: {
    credit?: { amount?: string } | null
    charge?: { amount?: string } | null
  } | null
}

/** Why a previewed renewal move must not go ahead, or null when it charges and credits nothing. */
export function renewalMoveProblem(preview: RenewalPreview): string | null {
  if (preview.immediate_transaction) return 'would bill now'
  const charge = Number(preview.update_summary?.charge?.amount ?? 0)
  const credit = Number(preview.update_summary?.credit?.amount ?? 0)
  if (charge > 0) return `would charge ${charge}`
  if (credit > 0) return `would credit ${credit}`
  return null
}

/** Gives a referrer who is not on the paid plan the plan's runs and cards for each month. */
export const giveRunsAndCards = internalMutation({
  args: { referralId: v.id('referrals') },
  returns: v.null(),
  handler: async (ctx, { referralId }) => {
    const row = await ctx.db.get(referralId)
    if (!row || row.reward) return null
    const user = await ctx.db.get(row.referrerId)
    if (!user) return null
    const months = row.months ?? 1
    const now = Date.now()
    await ctx.db.patch(user._id, {
      bonusRuns: Math.max(0, user.bonusRuns ?? 0) + planRunsPerMonth() * months,
      cardsUntil: addMonths(Math.max(now, user.cardsUntil ?? 0), months),
    })
    await ctx.db.patch(row._id, { reward: 'runs' })
    return null
  },
})

/**
 * One renewal move at a time per referrer: two months earned together would otherwise both read
 * the same renewal date and move it on once. False while another is under way.
 */
export const claimRewardTurn = internalMutation({
  args: { referrerId: v.id('users') },
  returns: v.boolean(),
  handler: async (ctx, { referrerId }) => {
    const user = await ctx.db.get(referrerId)
    if (!user) return false
    if (user.referralRewardingAt && Date.now() - user.referralRewardingAt < 5 * 60_000) return false
    await ctx.db.patch(referrerId, { referralRewardingAt: Date.now() })
    return true
  },
})

export const endRewardTurn = internalMutation({
  args: { referrerId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { referrerId }) => {
    if (await ctx.db.get(referrerId))
      await ctx.db.patch(referrerId, { referralRewardingAt: undefined })
    return null
  },
})

export const markRewarded = internalMutation({
  args: {
    referralId: v.id('referrals'),
    reward: v.union(v.literal('subscription'), v.literal('owner')),
    note: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { referralId, reward, note }) => {
    await ctx.db.patch(referralId, { reward, ...(note ? { note } : {}) })
    return null
  },
})

/**
 * Gives an earned month. On the paid plan the next renewal moves on by the months, with nothing
 * billed; if Paddle refuses, the owner is asked to do it by hand. Anyone else gets runs and cards.
 */
export const reward = internalAction({
  args: { referralId: v.id('referrals') },
  returns: v.null(),
  handler: async (ctx, { referralId }) => {
    const state = await ctx.runQuery(internal.referrals.rewardState, { referralId })
    if (!state) return null
    let how: 'subscription' | 'runs' | 'owner' = 'runs'
    if (state.subscriptionId) {
      if (
        !(await ctx.runMutation(internal.referrals.claimRewardTurn, {
          referrerId: state.referrerId,
        }))
      ) {
        await ctx.scheduler.runAfter(2 * 60_000, internal.referrals.reward, { referralId })
        return null
      }
      try {
        const subscription = await paddle<{ next_billed_at: string | null }>(
          'GET',
          `/subscriptions/${state.subscriptionId}`,
        )
        if (!subscription.next_billed_at) throw new Error('No next billing date')
        const next = addMonths(Date.parse(subscription.next_billed_at), state.months)
        const change = {
          next_billed_at: new Date(next).toISOString(),
          proration_billing_mode: 'do_not_bill',
        }
        // Paddle previews the change first: it goes ahead only if nothing is charged or credited.
        const preview = await paddle<RenewalPreview>(
          'PATCH',
          `/subscriptions/${state.subscriptionId}/preview`,
          change,
        )
        const problem = renewalMoveProblem(preview)
        if (problem) throw new Error(`Paddle's preview ${problem}`)
        const moved = await paddle<RenewalPreview>(
          'PATCH',
          `/subscriptions/${state.subscriptionId}`,
          change,
        )
        const movedTo = Date.parse(moved.next_billed_at ?? '')
        if (!Number.isFinite(movedTo) || Math.abs(movedTo - next) > DAY_MS)
          throw new Error(`Paddle kept the renewal on ${moved.next_billed_at ?? 'no date'}`)
        how = 'subscription'
        await ctx.runMutation(internal.referrals.markRewarded, { referralId, reward: how })
        await ctx.runAction(internal.email.sendOwnerNote, {
          subject: 'A referral month was given',
          body: `Subscription ${state.subscriptionId} (${state.email ?? 'no email'}) now renews ${state.months} month(s) later, on ${new Date(movedTo).toISOString().slice(0, 10)}, for inviting a friend who paid. Nothing was charged or credited. Its billing period now ends ${moved.current_billing_period?.ends_at ?? 'unknown'}.`,
        })
      } catch (error) {
        how = 'owner'
        await ctx.runMutation(internal.referrals.markRewarded, {
          referralId,
          reward: how,
          note: String(error).slice(0, 500),
        })
        await ctx.runAction(internal.email.sendOwnerNote, {
          subject: 'Give a referral month by hand',
          body: `${state.email ?? 'A referrer'} earned ${state.months} free month(s), but moving subscription ${state.subscriptionId} on in Paddle failed (${String(error)}). Move its next billing date on by ${state.months} month(s) in Paddle, with nothing billed.`,
        })
      } finally {
        await ctx.runMutation(internal.referrals.endRewardTurn, { referrerId: state.referrerId })
      }
    } else {
      await ctx.runMutation(internal.referrals.giveRunsAndCards, { referralId })
    }
    if (state.email)
      await ctx.runAction(internal.email.sendReferralEarned, {
        to: state.email,
        months: state.months,
        how,
      })
    return null
  },
})

/** Owner view: `npx convex run --prod referrals:report`. Emails' domains only. */
export const report = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('referrals').order('desc').take(200)
    return rows.map((r) => ({
      id: r._id,
      status: r.status,
      interval: r.interval ?? null,
      months: r.months ?? null,
      reward: r.reward ?? null,
      note: r.note ?? null,
      createdAt: new Date(r.createdAt).toISOString().slice(0, 10),
    }))
  },
})

/** Account deletion removes the person's invites, both ways. */
export async function deleteReferralsFor(ctx: MutationCtx, userId: Id<'users'>) {
  const asReferrer = await ctx.db
    .query('referrals')
    .withIndex('by_referrer', (q) => q.eq('referrerId', userId))
    .collect()
  const asFriend = await ctx.db
    .query('referrals')
    .withIndex('by_friend', (q) => q.eq('friendId', userId))
    .collect()
  for (const row of [...asReferrer, ...asFriend]) await ctx.db.delete(row._id)
}
