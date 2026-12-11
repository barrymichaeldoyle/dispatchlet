import { convexTest } from 'convex-test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import schema from './schema'
import { productUpdateMessage } from './email'
import { PRODUCT_UPDATES_FROM } from './productUpdates'

const modules = import.meta.glob('./**/*.*s')

afterEach(() => vi.useRealTimers())

describe('product updates', () => {
  beforeEach(() => vi.useFakeTimers())

  it('are on for new accounts, off for older ones until they opt in', async () => {
    const t = convexTest(schema, modules)
    vi.setSystemTime(PRODUCT_UPDATES_FROM - 86_400_000)
    const old = await t.run((ctx) => ctx.db.insert('users', { email: 'old@example.com' }))
    vi.setSystemTime(PRODUCT_UPDATES_FROM + 86_400_000)
    await t.run((ctx) => ctx.db.insert('users', { email: 'new@example.com' }))
    await t.run((ctx) =>
      ctx.db.insert('users', { email: 'off@example.com', productUpdates: false }),
    )

    let list = await t.mutation(internal.productUpdates.prepareRecipients, {})
    expect(list.map((r) => r.email)).toEqual(['new@example.com'])

    const asOld = t.withIdentity({ subject: `${old}|session` })
    expect((await asOld.query(api.users.usage, {}))?.productUpdates).toBe(false)
    await asOld.mutation(api.users.setEmailPrefs, { productUpdates: true })
    list = await t.mutation(internal.productUpdates.prepareRecipients, {})
    expect(list.map((r) => r.email).sort()).toEqual(['new@example.com', 'old@example.com'])
  })

  it('unsubscribe by token, and a dry run sends nothing', async () => {
    const t = convexTest(schema, modules)
    vi.setSystemTime(PRODUCT_UPDATES_FROM + 1)
    await t.run((ctx) => ctx.db.insert('users', { email: 'a@example.com' }))
    const [recipient] = await t.mutation(internal.productUpdates.prepareRecipients, {})
    expect(await t.query(internal.productUpdates.byToken, { token: recipient!.token })).toEqual({
      subscribed: true,
    })
    expect(
      await t.action(internal.productUpdates.send, {
        key: 'test-update',
        subject: 'News',
        paragraphs: ['Hello'],
      }),
    ).toEqual({ recipients: 1, sent: 0, domains: ['example.com'] })
    expect(await t.mutation(internal.productUpdates.unsubscribe, { token: recipient!.token })).toBe(
      true,
    )
    expect(await t.mutation(internal.productUpdates.unsubscribe, { token: 'nope' })).toBe(false)
    expect(await t.mutation(internal.productUpdates.prepareRecipients, {})).toEqual([])
  })

  it('carries one-click unsubscribe headers', () => {
    const message = productUpdateMessage('a@example.com', 'News', ['Line one'], 'abc')
    expect(message.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    expect(message.headers['List-Unsubscribe']).toContain('/email/unsubscribe?token=abc')
    expect(message.text).toContain('Unsubscribe:')
  })
})
