import { convexTest, type TestConvex } from 'convex-test'
import { getFunctionName } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import schema from './schema'

const modules = import.meta.glob('./**/*.*s')
const DAY = 86_400_000

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'))
  vi.stubEnv('PADDLE_API_KEY', 'key')
  vi.stubEnv('PADDLE_CLIENT_TOKEN', 'token')
  vi.stubEnv('PADDLE_PRICE_MONTHLY', 'pri_month')
  vi.stubEnv('PADDLE_PRICE_YEARLY', 'pri_year')
  vi.stubEnv('PADDLE_REFERRAL_DISCOUNT_MONTHLY', 'dsc_month')
  vi.stubEnv('PADDLE_REFERRAL_DISCOUNT_YEARLY', 'dsc_year')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

async function person(t: TestConvex<typeof schema>, name: string) {
  const userId = await t.run((ctx) =>
    ctx.db.insert('users', { email: `${name.toLowerCase()}@example.com`, name }),
  )
  return { userId, as: t.withIdentity({ subject: `${userId}|session` }) }
}

const subscription = (userId: Id<'users'>, over: Record<string, unknown> = {}) => ({
  id: `sub_${userId}`,
  status: 'active',
  customer_id: `ctm_${userId}`,
  custom_data: { app: 'dispatchlet', userId },
  items: [{ price: { id: 'pri_month' } }],
  current_billing_period: {
    starts_at: new Date(Date.now()).toISOString(),
    ends_at: new Date(Date.now() + 30 * DAY).toISOString(),
  },
  scheduled_change: null,
  ...over,
})

const yearly = (userId: Id<'users'>) =>
  subscription(userId, {
    items: [{ price: { id: 'pri_year' } }],
    current_billing_period: {
      starts_at: new Date(Date.now()).toISOString(),
      ends_at: new Date(Date.now() + 365 * DAY).toISOString(),
    },
  })

async function invited(t: TestConvex<typeof schema>) {
  const referrer = await person(t, 'Ana')
  const friend = await person(t, 'Sam')
  const code = await referrer.as.mutation(api.referrals.ensureCode, {})
  expect(await friend.as.mutation(api.referrals.claim, { code })).toBe('claimed')
  return { referrer, friend, code }
}

const referralOf = (t: TestConvex<typeof schema>, friendId: Id<'users'>) =>
  t.run((ctx) =>
    ctx.db
      .query('referrals')
      .withIndex('by_friend', (q) => q.eq('friendId', friendId))
      .first(),
  )

describe('invite links', () => {
  it('keeps one code per person and links only new accounts, once', async () => {
    const t = convexTest(schema, modules)
    const { referrer, friend, code } = await invited(t)
    expect(await referrer.as.mutation(api.referrals.ensureCode, {})).toBe(code)
    expect(await referrer.as.mutation(api.referrals.claim, { code })).toBe('own')
    expect(await friend.as.mutation(api.referrals.claim, { code })).toBe('already')
    const stranger = await person(t, 'Lee')
    expect(await stranger.as.mutation(api.referrals.claim, { code: 'nope1234' })).toBe('unknown')
    const late = await person(t, 'Old')
    // Older than the 14 days in which a link may be claimed.
    vi.setSystemTime(Date.now() + 15 * DAY)
    expect(await late.as.mutation(api.referrals.claim, { code })).toBe('not-new')
  })

  it('offers the friend a free first month until they subscribe', async () => {
    const t = convexTest(schema, modules)
    const { friend } = await invited(t)
    expect(await friend.as.query(api.referrals.friendOffer, {})).toEqual({ referrerName: 'Ana' })
    expect(await t.query(internal.referrals.offerFor, { userId: friend.userId })).toBe(true)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    expect(await friend.as.query(api.referrals.friendOffer, {})).toBeNull()
    expect((await referralOf(t, friend.userId))?.status).toBe('subscribed')
  })
})

describe('scheduled names', () => {
  it('keeps the names jobs are scheduled under, weeks ahead', () => {
    // Pending jobs hold these names; see the note at the top of referrals.ts before renaming.
    expect(getFunctionName(internal.referrals.check)).toBe('referrals:check')
    expect(getFunctionName(internal.referrals.reward)).toBe('referrals:reward')
  })
})

describe('earning a month', () => {
  it('gives a friend whose renewal failed about three weeks to pay', async () => {
    const t = convexTest(schema, modules)
    const { friend } = await invited(t)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    const row = (await referralOf(t, friend.userId))!
    // The renewal fails on day 30 and Paddle keeps retrying: past_due through every recheck.
    vi.setSystemTime(Date.now() + 30 * DAY)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId, {
        status: 'past_due',
        current_billing_period: {
          starts_at: new Date(Date.now() - 30 * DAY).toISOString(),
          ends_at: new Date(Date.now()).toISOString(),
        },
      }),
    })
    for (const result of ['waiting', 'waiting', 'waiting', 'waiting: past due'])
      expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe(result)
    // Day 51: the payment goes through and a new period starts; the last check counts it.
    vi.setSystemTime(Date.now() + 21 * DAY)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe('earned: 1')
  })

  it('lapses a friend still unpaid at the last check', async () => {
    const t = convexTest(schema, modules)
    const { friend } = await invited(t)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    const row = (await referralOf(t, friend.userId))!
    vi.setSystemTime(Date.now() + 30 * DAY)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId, { status: 'past_due' }),
    })
    for (const result of ['waiting', 'waiting', 'waiting', 'waiting: past due', 'lapsed: not paid'])
      expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe(result)
  })

  it('waits for a monthly friend to renew, then gives a free referrer runs and cards', async () => {
    const t = convexTest(schema, modules)
    const { referrer, friend } = await invited(t)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    const row = (await referralOf(t, friend.userId))!
    // A month on, the free month is still the current period: not paid yet.
    vi.setSystemTime(Date.now() + 29 * DAY)
    expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe('waiting')
    vi.setSystemTime(Date.now() + 2 * DAY)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(friend.userId),
    })
    expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe('earned: 1')
    await t.mutation(internal.referrals.giveRunsAndCards, { referralId: row._id })
    await t.mutation(internal.referrals.giveRunsAndCards, { referralId: row._id })
    const user = await t.run((ctx) => ctx.db.get(referrer.userId))
    expect(user?.bonusRuns).toBe(60)
    expect(user?.cardsUntil).toBeGreaterThan(Date.now() + 27 * DAY)
    expect(await referrer.as.query(api.referrals.mine, {})).toMatchObject({
      enabled: true,
      earned: 1,
      monthsEarned: 1,
    })
  })

  it('gives two months for a yearly friend, and lapses a plan that ended', async () => {
    const t = convexTest(schema, modules)
    const { friend } = await invited(t)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: yearly(friend.userId),
    })
    const row = (await referralOf(t, friend.userId))!
    vi.setSystemTime(Date.now() + 31 * DAY)
    expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe('earned: 2')

    const other = await invited(t)
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(other.friend.userId),
    })
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date(Date.now() + 1000).toISOString(),
      subscription: subscription(other.friend.userId, {
        status: 'canceled',
        current_billing_period: null,
        canceled_at: new Date(Date.now() + 1000).toISOString(),
      }),
    })
    const lapsing = (await referralOf(t, other.friend.userId))!
    vi.setSystemTime(Date.now() + 31 * DAY)
    expect(await t.mutation(internal.referrals.check, { referralId: lapsing._id })).toBe(
      'lapsed: not paid',
    )
  })

  it('stops at 12 months a year', async () => {
    const t = convexTest(schema, modules)
    const { referrer, friend } = await invited(t)
    await t.run(async (ctx) => {
      for (let i = 0; i < 6; i++) {
        const other = await ctx.db.insert('users', { email: `f${i}@example.com` })
        await ctx.db.insert('referrals', {
          referrerId: referrer.userId,
          friendId: other,
          status: 'earned',
          months: 2,
          earnedAt: Date.now() - DAY,
          createdAt: Date.now() - DAY,
        })
      }
    })
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: yearly(friend.userId),
    })
    const row = (await referralOf(t, friend.userId))!
    vi.setSystemTime(Date.now() + 31 * DAY)
    expect(await t.mutation(internal.referrals.check, { referralId: row._id })).toBe('lapsed: cap')
  })
})

describe('moving a renewal on', () => {
  it('goes ahead only when Paddle’s preview charges and credits nothing', async () => {
    const { renewalMoveProblem } = await import('./referrals')
    expect(renewalMoveProblem({ immediate_transaction: null, update_summary: null })).toBeNull()
    expect(
      renewalMoveProblem({
        update_summary: { charge: { amount: '0' }, credit: { amount: '0' } },
      }),
    ).toBeNull()
    expect(renewalMoveProblem({ immediate_transaction: { id: 'txn_1' } })).toBe('would bill now')
    expect(renewalMoveProblem({ update_summary: { charge: { amount: '1200' } } })).toBe(
      'would charge 1200',
    )
    expect(renewalMoveProblem({ update_summary: { credit: { amount: '300' } } })).toBe(
      'would credit 300',
    )
  })
})

describe('who an invite is from', () => {
  it('gives a known code’s first name, and nothing while the program is off', async () => {
    const t = convexTest(schema, modules)
    const { code } = await invited(t)
    expect(await t.query(internal.referrals.inviter, { code })).toEqual({ name: 'Ana' })
    expect(await t.query(internal.referrals.inviter, { code: 'zzzzzzzz' })).toBeNull()
    vi.stubEnv('PADDLE_REFERRAL_DISCOUNT_YEARLY', '')
    expect(await t.query(internal.referrals.inviter, { code })).toBeNull()
  })
})
