import { convexTest } from 'convex-test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { internal } from './_generated/api'
import { verifyPaddleSignature } from './billing'
import { addMonths, allowanceFor, outOfRunsMessage, planWindowStart } from './lib/limits'
import schema from './schema'

const modules = import.meta.glob('./**/*.*s')

const DAY = 86_400_000

async function sign(body: string, secret: string, ts: number) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}:${body}`))
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `ts=${ts};h1=${hex}`
}

describe('bonus runs', () => {
  it('adds to the free and plan runs, and never to dry runs', () => {
    expect(allowanceFor({ freeRunsUsed: 10, bonusRuns: 20 })).toMatchObject({
      runsLeft: 20,
      runsAllowed: 30,
      dryRunsLeft: 3,
    })
    expect(allowanceFor({ freeRunsUsed: 4, bonusRuns: 5 }).runsLeft).toBe(11)
    expect(allowanceFor({ anthropicKeyEnc: 'k', bonusRuns: 5 }).runsLeft).toBeNull()
  })
})

describe('the Paddle signature', () => {
  it('accepts a fresh, correct signature and refuses anything else', async () => {
    const now = Date.UTC(2026, 11, 8)
    const ts = Math.floor(now / 1000)
    const header = await sign('{"a":1}', 'secret', ts)
    expect(await verifyPaddleSignature(header, '{"a":1}', 'secret', now)).toBe(true)
    expect(await verifyPaddleSignature(header, '{"a":2}', 'secret', now)).toBe(false)
    expect(await verifyPaddleSignature(header, '{"a":1}', 'other', now)).toBe(false)
    expect(await verifyPaddleSignature(header, '{"a":1}', 'secret', now + 10 * 60_000)).toBe(false)
    expect(await verifyPaddleSignature(null, '{"a":1}', 'secret', now)).toBe(false)
  })

  it('accepts any of several signatures while the secret is rotated', async () => {
    const now = Date.UTC(2026, 11, 8)
    const ts = Math.floor(now / 1000)
    const good = (await sign('{"a":1}', 'new', ts)).split(';')[1]
    const header = `ts=${ts};h1=${'0'.repeat(64)};${good}`
    expect(await verifyPaddleSignature(header, '{"a":1}', 'new', now)).toBe(true)
  })
})

describe('the plan allowance', () => {
  const start = Date.UTC(2026, 0, 15)
  const plan = (interval: 'month' | 'year') => ({
    status: 'active',
    periodStart: start,
    periodEnd: interval === 'year' ? Date.UTC(2027, 0, 15) : Date.UTC(2026, 1, 15),
  })

  it('gives a yearly plan its runs a month at a time', () => {
    expect(planWindowStart(start, Date.UTC(2026, 0, 20))).toBe(start)
    expect(planWindowStart(start, Date.UTC(2026, 2, 20))).toBe(Date.UTC(2026, 2, 15))
    const user = { plan: plan('year'), planWindowStart: start, planRunsUsed: 60 }
    expect(allowanceFor(user, Date.UTC(2026, 0, 20)).runsLeft).toBe(0)
    expect(allowanceFor(user, Date.UTC(2026, 1, 16)).runsLeft).toBe(60)
  })

  it('keeps month ends inside their month', () => {
    expect(addMonths(Date.UTC(2026, 0, 31), 1)).toBe(Date.UTC(2026, 1, 28))
    expect(addMonths(Date.UTC(2026, 0, 31), 2)).toBe(Date.UTC(2026, 2, 31))
    expect(planWindowStart(Date.UTC(2026, 0, 31), Date.UTC(2026, 2, 5))).toBe(Date.UTC(2026, 1, 28))
  })

  it('keeps a failed renewal live while Paddle retries', () => {
    const user = { plan: { ...plan('month'), status: 'past_due' } }
    expect(allowanceFor(user, Date.UTC(2026, 2, 10)).plan).toBe(true)
  })

  it('falls back to the free runs once the plan has ended', () => {
    const user = { plan: { ...plan('month'), status: 'canceled' }, freeRunsUsed: 10 }
    expect(allowanceFor(user, Date.UTC(2026, 0, 20))).toMatchObject({ plan: false, runsLeft: 0 })
    expect(outOfRunsMessage(user, false, Date.UTC(2026, 0, 20))).toMatch(/^No free runs left/)
  })

  it('says when the plan runs come back', () => {
    const user = { plan: plan('month'), planWindowStart: start, planRunsUsed: 60 }
    expect(outOfRunsMessage(user, false, Date.UTC(2026, 0, 20))).toMatch(
      /^No runs left this month\. They come back on 15 February\./,
    )
  })
})

const subscription = (userId: string, over: Record<string, unknown> = {}) => ({
  id: 'sub_1',
  status: 'active',
  customer_id: 'ctm_1',
  custom_data: { app: 'dispatchlet', userId },
  items: [{ price: { id: 'pri_month' } }],
  current_billing_period: {
    starts_at: new Date(Date.now() - DAY).toISOString(),
    ends_at: new Date(Date.now() + 29 * DAY).toISOString(),
  },
  scheduled_change: null,
  ...over,
})

describe('the subscription webhook', () => {
  beforeEach(() => {
    vi.stubEnv('PADDLE_PRICE_MONTHLY', 'pri_month')
    vi.stubEnv('PADDLE_PRICE_YEARLY', 'pri_year')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('starts the plan, ignores older events and other prices, and ends it', async () => {
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) =>
      ctx.db.insert('users', { email: 'a@example.com', freeRunsUsed: 10 }),
    )
    const apply = (occurredAt: string, s: unknown) =>
      t.mutation(internal.billing.applySubscription, { occurredAt, subscription: s })
    const now = Date.now()
    expect(await apply(new Date(now).toISOString(), subscription(userId))).toBe('applied: active')
    let user = await t.run((ctx) => ctx.db.get(userId))
    expect(allowanceFor(user!)).toMatchObject({ plan: true, runsLeft: 60 })
    expect(
      await apply(new Date(now - 60_000).toISOString(), subscription(userId, { status: 'paused' })),
    ).toBe('ignored: older than the stored plan')
    expect(
      await apply(
        new Date(now + 1000).toISOString(),
        subscription(userId, { items: [{ price: { id: 'pri_season_pass' } }] }),
      ),
    ).toBe('ignored: not a Dispatchlet price')
    expect(
      await apply(
        new Date(now + 2000).toISOString(),
        subscription(userId, { status: 'canceled', current_billing_period: null }),
      ),
    ).toBe('applied: canceled')
    user = await t.run((ctx) => ctx.db.get(userId))
    expect(allowanceFor(user!)).toMatchObject({ plan: false, runsLeft: 0 })
  })

  it('ignores a stale event from an earlier subscription, and one for a deleted account', async () => {
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'c@example.com' }))
    const apply = (occurredAt: number, s: unknown) =>
      t.mutation(internal.billing.applySubscription, {
        occurredAt: new Date(occurredAt).toISOString(),
        subscription: s,
      })
    const now = Date.now()
    await apply(now, subscription(userId, { id: 'sub_new' }))
    expect(
      await apply(now - 60_000, subscription(userId, { id: 'sub_old', status: 'paused' })),
    ).toBe('ignored: older than the stored plan')
    const gone = await t.run(async (ctx) => {
      const id = await ctx.db.insert('users', {
        email: 'gone@example.com',
        paddleCustomerId: 'ctm_9',
      })
      await ctx.db.delete(id)
      await ctx.db.insert('users', { email: 'gone@example.com', paddleCustomerId: 'ctm_9' })
      return id
    })
    expect(await apply(now, subscription(gone, { customer_id: 'ctm_9' }))).toBe(
      'ignored: the account it was bought for is gone',
    )
  })

  it('finds the account by Paddle customer when the custom data is missing', async () => {
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) =>
      ctx.db.insert('users', { email: 'b@example.com', paddleCustomerId: 'ctm_1' }),
    )
    expect(
      await t.mutation(internal.billing.applySubscription, {
        occurredAt: new Date().toISOString(),
        subscription: subscription('not-an-id', { custom_data: null }),
      }),
    ).toBe('applied: active')
    const user = await t.run((ctx) => ctx.db.get(userId))
    expect(user?.plan?.subscriptionId).toBe('sub_1')
  })
})

describe('a renewal moved on', () => {
  beforeEach(() => {
    vi.stubEnv('PADDLE_PRICE_MONTHLY', 'pri_month')
    vi.stubEnv('PADDLE_PRICE_YEARLY', 'pri_year')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('keeps the plan on until next_billed_at when it is later than the period', async () => {
    const t = convexTest(schema, modules)
    const userId = await t.run((ctx) => ctx.db.insert('users', { email: 'a@example.com' }))
    const later = Date.now() + 59 * DAY
    await t.mutation(internal.billing.applySubscription, {
      occurredAt: new Date().toISOString(),
      subscription: subscription(userId, { next_billed_at: new Date(later).toISOString() }),
    })
    const user = await t.run((ctx) => ctx.db.get(userId))
    expect(user?.plan?.periodEnd).toBe(later)
    expect(allowanceFor(user!, Date.now() + 45 * DAY).plan).toBe(true)
  })
})
