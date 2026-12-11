import { convexTest } from 'convex-test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import schema from './schema'

const modules = import.meta.glob('./**/*.*s')

beforeEach(() => vi.stubEnv('OWNER_EMAIL', 'boss@example.com'))
afterEach(() => vi.unstubAllEnvs())

async function setup() {
  const t = convexTest(schema, modules)
  const ids = await t.run(async (ctx) => {
    const owner = await ctx.db.insert('users', { email: 'boss@example.com', name: 'Boss' })
    const person = await ctx.db.insert('users', { email: 'sam@example.com', name: 'Sam Lee' })
    const now = Date.now()
    const feedbackId = await ctx.db.insert('feedback', {
      userId: person,
      requestId: 'r1',
      category: 'idea',
      message: 'Threads support, please.',
      source: 'app',
      status: 'new',
      createdAt: now,
      updatedAt: now,
    })
    return { owner, person, feedbackId }
  })
  return {
    t,
    ...ids,
    asOwner: t.withIdentity({ subject: `${ids.owner}|s` }),
    asPerson: t.withIdentity({ subject: `${ids.person}|s` }),
  }
}

describe('the owner page', () => {
  it('shows the inbox and invites to the owner and nothing to anyone else', async () => {
    const { asOwner, asPerson } = await setup()
    const inbox = await asOwner.query(api.owner.feedback, {})
    expect(inbox?.items).toHaveLength(1)
    expect(inbox?.items[0]).toMatchObject({ email: 'sam@example.com', status: 'new' })
    expect(inbox?.counts.new).toBe(1)
    expect(await asOwner.query(api.owner.referrals, {})).toEqual([])
    expect(await asPerson.query(api.owner.feedback, {})).toBeNull()
    expect(await asPerson.query(api.owner.referrals, {})).toBeNull()
    expect(await asOwner.query(api.users.viewer, {})).toMatchObject({ owner: true })
    expect(await asPerson.query(api.users.viewer, {})).toMatchObject({ owner: false })
  })

  it('answers with thanks runs once, and triages quietly', async () => {
    const { t, asOwner, asPerson, person, feedbackId } = await setup()
    await expect(
      asPerson.mutation(api.owner.answer, { id: feedbackId, status: 'done' }),
    ).rejects.toThrow(/owner/)
    const first = await asOwner.mutation(api.owner.answer, {
      id: feedbackId,
      status: 'planned',
      reply: 'On the list.',
      giftRuns: 20,
      email: false,
    })
    expect(first).toEqual({ bonusRuns: 20, emailed: false })
    // Answering again tops up to the new figure, never adds the whole gift twice.
    await asOwner.mutation(api.owner.answer, {
      id: feedbackId,
      status: 'done',
      giftRuns: 30,
      email: false,
    })
    expect((await t.run((ctx) => ctx.db.get(person)))?.bonusRuns).toBe(30)
    await asOwner.mutation(api.owner.triage, { id: feedbackId, status: 'done', note: 'Shipped.' })
    const row = await t.run((ctx) => ctx.db.get(feedbackId))
    expect(row).toMatchObject({ status: 'done', note: 'Shipped.', reply: 'On the list.' })
  })
})
