import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { answerFeedback, FEEDBACK_GIFT_MAX_RUNS, feedbackStatus } from './feedback'

/**
 * The owner page (/app/owner): what only the person running Dispatchlet sees, kept out of
 * Settings so Settings shows the owner exactly what everyone else sees. Every function here
 * answers null or refuses for anyone else.
 */

/** Whether this is the owner's account: the address in OWNER_EMAIL, or the alert address. */
export function isOwner(email: string | undefined | null): boolean {
  const owner = (
    process.env.OWNER_EMAIL ??
    process.env.ALERT_EMAIL ??
    'barry@dispatchlet.com'
  ).toLowerCase()
  return Boolean(email) && email!.toLowerCase() === owner
}

/** The signed-in owner, or null for anyone else. */
export async function ownerOf(ctx: QueryCtx): Promise<Doc<'users'> | null> {
  const userId = await getAuthUserId(ctx)
  const me = userId ? await ctx.db.get(userId) : null
  return me && isOwner(me.email) ? me : null
}

const firstName = (user: Doc<'users'> | null) => user?.name?.trim().split(/\s+/)[0] || null

/** The feedback inbox, newest first; `status` narrows it. */
export const feedback = query({
  args: { status: v.optional(feedbackStatus) },
  handler: async (ctx, { status }) => {
    if (!(await ownerOf(ctx))) return null
    const rows = status
      ? await ctx.db
          .query('feedback')
          .withIndex('by_status', (q) => q.eq('status', status))
          .order('desc')
          .take(100)
      : await ctx.db.query('feedback').order('desc').take(100)
    const counts = { new: 0, reviewing: 0, planned: 0, done: 0, declined: 0 }
    for (const row of await ctx.db.query('feedback').take(2_000)) counts[row.status] += 1
    const items = await Promise.all(
      rows.map(async (row) => {
        const user = await ctx.db.get(row.userId)
        return {
          id: row._id,
          category: row.category,
          source: row.source,
          message: row.message,
          status: row.status,
          note: row.note ?? null,
          reply: row.reply ?? null,
          giftRuns: row.giftRuns ?? 0,
          answeredAt: row.answeredAt ?? null,
          createdAt: row.createdAt,
          automationName: row.automationName ?? null,
          name: user?.name ?? null,
          email: user?.email ?? null,
        }
      }),
    )
    return { items, counts, maxGiftRuns: FEEDBACK_GIFT_MAX_RUNS }
  },
})

/** Answer one: the reply shows in their app and is emailed unless `email` is false. */
export const answer = mutation({
  args: {
    id: v.id('feedback'),
    status: feedbackStatus,
    reply: v.optional(v.string()),
    giftRuns: v.optional(v.number()),
    email: v.optional(v.boolean()),
  },
  returns: v.object({ bonusRuns: v.number(), emailed: v.boolean() }),
  handler: async (ctx, args) => {
    if (!(await ownerOf(ctx))) throw new ConvexError('Only the owner can answer feedback')
    return await answerFeedback(ctx, args)
  },
})

/** Triage without telling the person: a status and a private note, never shown to them. */
export const triage = mutation({
  args: { id: v.id('feedback'), status: feedbackStatus, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, status, note }) => {
    if (!(await ownerOf(ctx))) throw new ConvexError('Only the owner can triage feedback')
    const row = await ctx.db.get(id)
    if (!row) throw new ConvexError('Feedback not found')
    await ctx.db.patch(id, {
      status,
      note: note?.trim().slice(0, 2_000) || undefined,
      updatedAt: Date.now(),
    })
    return null
  },
})

/** Every invite, newest first, by first name only. */
export const referrals = query({
  args: {},
  handler: async (ctx) => {
    if (!(await ownerOf(ctx))) return null
    const rows = await ctx.db.query('referrals').order('desc').take(200)
    return await Promise.all(
      rows.map(async (r) => ({
        id: r._id,
        referrer: firstName(await ctx.db.get(r.referrerId)),
        friend: firstName(await ctx.db.get(r.friendId)),
        status: r.status,
        interval: r.interval ?? null,
        months: r.months ?? null,
        reward: r.reward ?? null,
        note: r.note ?? null,
        createdAt: r.createdAt,
        earnedAt: r.earnedAt ?? null,
      })),
    )
  },
})
