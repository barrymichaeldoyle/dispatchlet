import { convexTest } from 'convex-test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { internal } from './_generated/api'
import { verifyPaddleSignature } from './billing'
import { allowanceFor, outOfRunsMessage, planWindowStart } from './lib/limits'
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
