import { convexTest } from 'convex-test'
import { describe, expect, it } from 'vitest'
import { internal } from './_generated/api'
import { EMPTY_USAGE } from './lib/ai/pricing'
import schema from './schema'

const modules = import.meta.glob('./**/*.*s')

describe('the funnel report', () => {
  it('counts how far each account got, showing only the email domain', async () => {
    const t = convexTest(schema, modules)
    await t.run(async (ctx) => {
      await ctx.db.insert('users', { email: 'idle@example.com' })
      const userId = await ctx.db.insert('users', {
        email: 'maker@example.org',
        firstPlaybookAt: Date.now(),
        freeRunsUsed: 2,
      })
      const base = { userId, usage: EMPTY_USAGE, costUsd: 0, steps: [], startedAt: Date.now() }
      await ctx.db.insert('runs', {
        ...base,
        kind: 'scheduled',
        status: 'done',
        found: 2,
        posted: 1,
      })
      await ctx.db.insert('runs', { ...base, kind: 'scheduled', status: 'done', found: 0 })
      await ctx.db.insert('runs', { ...base, kind: 'scheduled', status: 'skipped' })
    })
    const { funnel, accounts } = await t.query(internal.funnel.report, {})
    expect(funnel).toMatchObject({ signedUp: 2, playbook: 1, ranOnce: 1, posted: 1 })
    const maker = accounts.find((a) => a.domain === 'example.org')
    expect(maker).toMatchObject({ runs: 2, skipped: 1, emptyRuns: 1, posted: 1 })
    expect(JSON.stringify(accounts)).not.toContain('@')
  })
})
