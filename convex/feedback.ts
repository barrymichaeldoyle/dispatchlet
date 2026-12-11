import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from './_generated/server'
import { funnelEvent } from './funnel'
import { internal } from './_generated/api'
import { automationOf, viewerId } from './automations'

export const FEEDBACK_LIMITS = {
  messageCharacters: 2_000,
  perDay: 10,
  cooldownMs: 5_000,
} as const

const category = v.union(v.literal('bug'), v.literal('idea'), v.literal('general'))
export const feedbackStatus = v.union(
  v.literal('new'),
  v.literal('reviewing'),
  v.literal('planned'),
  v.literal('done'),
  v.literal('declined'),
)

const receipt = v.object({
  id: v.id('feedback'),
  createdAt: v.number(),
  duplicate: v.boolean(),
})

const receiptOf = (row: Doc<'feedback'>, duplicate: boolean) => ({
  id: row._id,
  createdAt: row.createdAt,
  duplicate,
})

/**
 * Stores feedback the person chose to send. The request ID makes an uncertain retry return the
 * original receipt; context is checked for ownership and stored as references only.
 */
export const submit = mutation({
  args: {
    requestId: v.string(),
    category,
    message: v.string(),
    source: v.optional(v.union(v.literal('app'), v.literal('assistant'))),
    automationId: v.optional(v.id('automations')),
    runId: v.optional(v.id('runs')),
    chatTurnId: v.optional(v.id('automationChatTurns')),
  },
  returns: receipt,
  handler: async (ctx, args) => {
    const userId = await viewerId(ctx)
    const message = args.message.trim()
    if (!message || message.length > FEEDBACK_LIMITS.messageCharacters)
      throw new ConvexError('Write a message of 1–2,000 characters.')
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(args.requestId))
      throw new ConvexError('Use a request ID of 1–80 letters, numbers, underscores or hyphens.')
    const existing = await ctx.db
      .query('feedback')
      .withIndex('by_user_request', (q) => q.eq('userId', userId).eq('requestId', args.requestId))
      .unique()
    if (existing) {
      if (existing.message !== message)
        throw new ConvexError('This request ID was already used for a different message.')
      return receiptOf(existing, true)
    }

    let automationName: string | undefined
    if (args.automationId) {
      automationName = (await automationOf(ctx, userId, args.automationId)).name
    }
    if (args.runId) {
      const run = await ctx.db.get(args.runId)
      if (
        !run ||
        run.userId !== userId ||
        (args.automationId && run.automationId !== args.automationId)
      )
        throw new ConvexError('That run is not yours to attach.')
    }
    if (args.chatTurnId) {
      const turn = await ctx.db.get(args.chatTurnId)
      const conversation = turn ? await ctx.db.get(turn.conversationId) : null
      if (
        !turn ||
        turn.userId !== userId ||
        !conversation ||
        conversation.automationId !== args.automationId
      )
        throw new ConvexError('That assistant reply is not yours to attach.')
    }

    const now = Date.now()
    const recent = await ctx.db
      .query('feedback')
      .withIndex('by_user', (q) => q.eq('userId', userId).gte('createdAt', now - 86_400_000))
      .order('desc')
      .take(FEEDBACK_LIMITS.perDay + 1)
    // The same words sent again (a second click, a reopened form) are one submission.
    const same = recent.find((row) => row.message === message && row.category === args.category)
    if (same) return receiptOf(same, true)
    if (recent[0] && now - recent[0].createdAt < FEEDBACK_LIMITS.cooldownMs)
      throw new ConvexError('Please wait a few seconds before sending more feedback.')
    if (recent.length >= FEEDBACK_LIMITS.perDay)
      throw new ConvexError(
        'You have sent a lot of feedback today, thank you. Please try again tomorrow.',
      )

    // Any feedback answers the one-time ask on home.
    const user = await ctx.db.get(userId)
    if (user && !user.feedbackAskedAt) await ctx.db.patch(userId, { feedbackAskedAt: now })

    const id = await ctx.db.insert('feedback', {
      userId,
      requestId: args.requestId,
      category: args.category,
      message,
      source: args.source ?? 'app',
      automationId: args.automationId,
      automationName,
      runId: args.runId,
      chatTurnId: args.chatTurnId,
      status: 'new',
      createdAt: now,
      updatedAt: now,
    })
    await funnelEvent(
      ctx,
      'feedback_submitted',
      { category: args.category, source: args.source ?? 'app' },
      userId,
    )
    return receiptOf((await ctx.db.get(id))!, false)
  },
})

/** The signed-in person's own recent submissions, for receipts. Never anyone else's. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await viewerId(ctx)
    const seen = (await ctx.db.get(userId))?.feedbackSeenAt ?? 0
    const rows = await ctx.db
      .query('feedback')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .order('desc')
      .take(20)
    return rows.map((row) => ({
      id: row._id,
      category: row.category,
      message: row.message,
      automationName: row.automationName ?? null,
      status: row.status,
      reply: row.reply ?? null,
      giftRuns: row.giftRuns ?? null,
      answeredAt: row.answeredAt ?? null,
      /** Answered since the person last opened the form. */
      unread: (row.answeredAt ?? 0) > seen,
      createdAt: row.createdAt,
    }))
  },
})

/**
 * What the side bar and home need: how many answers the person has not seen yet, and whether to
 * ask how their first post went (once, after it reaches Buffer, unless they already wrote in).
 */
export const prompts = query({
  args: {},
  returns: v.object({ unread: v.number(), ask: v.boolean() }),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    const user = userId ? await ctx.db.get(userId) : null
    if (!user) return { unread: 0, ask: false }
    const seen = user.feedbackSeenAt ?? 0
    const rows = await ctx.db
      .query('feedback')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(20)
    return {
      unread: rows.filter((row) => (row.answeredAt ?? 0) > seen).length,
      ask: Boolean(user.firstPostAt) && !user.feedbackAskedAt,
    }
  },
})

/** Opening the form shows every answer, so they stop counting as new. */
export const markSeen = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await viewerId(ctx)
    await ctx.db.patch(userId, { feedbackSeenAt: Date.now() })
    return null
  },
})

/** "Not now" on the home ask: it is asked once only. */
export const dismissAsk = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await viewerId(ctx)
    const user = await ctx.db.get(userId)
    if (user && !user.feedbackAskedAt) await ctx.db.patch(userId, { feedbackAskedAt: Date.now() })
    return null
  },
})

/**
 * Owner triage. Internal functions are reachable only with deployment credentials, e.g.
 * `npx convex run feedback:triage '{"status":"new"}'` or the Convex dashboard.
 */
export const triage = internalQuery({
  args: { status: v.optional(feedbackStatus), limit: v.optional(v.number()) },
  handler: async (ctx, { status: wanted, limit }) => {
    const take = Math.min(Math.max(1, Math.floor(limit ?? 50)), 200)
    const rows = wanted
      ? await ctx.db
          .query('feedback')
          .withIndex('by_status', (q) => q.eq('status', wanted))
          .order('desc')
          .take(take)
      : await ctx.db.query('feedback').order('desc').take(take)
    return await Promise.all(
      rows.map(async (row) => ({
        ...row,
        email: (await ctx.db.get(row.userId))?.email ?? null,
      })),
    )
  },
})

export const setStatus = internalMutation({
  args: { id: v.id('feedback'), status: feedbackStatus, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, status: next, note }) => {
    const row = await ctx.db.get(id)
    if (!row) throw new ConvexError('Feedback not found')
    await ctx.db.patch(id, {
      status: next,
      ...(note !== undefined ? { note: note.slice(0, 2_000) } : {}),
      updatedAt: Date.now(),
    })
    return null
  },
})

export const FEEDBACK_GIFT_MAX_RUNS = 200

/**
 * Owner answer: sets the status, shows the reply in the person's app, gives thanks runs and
 * emails them. Runs are given once per feedback; answering again only tops up to the new figure.
 * `npx convex run --prod feedback:answer '{"id":"…","status":"done","reply":"Shipped today.","giftRuns":20}'`
 */
export const answer = internalMutation({
  args: {
    id: v.id('feedback'),
    status: feedbackStatus,
    reply: v.optional(v.string()),
    giftRuns: v.optional(v.number()),
    /** Set false to answer quietly, without an email. */
    email: v.optional(v.boolean()),
  },
  returns: v.object({ bonusRuns: v.number(), emailed: v.boolean() }),
  handler: (ctx, args) => answerFeedback(ctx, args),
})

/** The answer itself, shared by the command line and the owner page. */
export async function answerFeedback(
  ctx: MutationCtx,
  args: {
    id: Id<'feedback'>
    status: Doc<'feedback'>['status']
    reply?: string
    giftRuns?: number
    email?: boolean
  },
): Promise<{ bonusRuns: number; emailed: boolean }> {
  const row = await ctx.db.get(args.id)
  if (!row) throw new ConvexError('Feedback not found')
  const reply = args.reply?.trim().slice(0, 2_000) || row.reply
  const wanted = Math.floor(args.giftRuns ?? row.giftRuns ?? 0)
  if (wanted < 0 || wanted > FEEDBACK_GIFT_MAX_RUNS)
    throw new ConvexError(`Give 0–${FEEDBACK_GIFT_MAX_RUNS} runs.`)
  const added = Math.max(0, wanted - (row.giftRuns ?? 0))
  const user = await ctx.db.get(row.userId)
  if (!user) throw new ConvexError('That person no longer has an account')
  const bonusRuns = (user.bonusRuns ?? 0) + added
  if (added) await ctx.db.patch(user._id, { bonusRuns })
  const now = Date.now()
  await ctx.db.patch(row._id, {
    status: args.status,
    reply,
    giftRuns: wanted || undefined,
    answeredAt: now,
    updatedAt: now,
  })
  const emailed = args.email !== false && Boolean(user.email)
  if (emailed)
    await ctx.scheduler.runAfter(0, internal.email.sendFeedbackAnswer, {
      feedbackId: row._id,
      addedRuns: added,
    })
  return { bonusRuns, emailed }
}

/** What the answer email needs. */
export const forAnswerEmail = internalQuery({
  args: { feedbackId: v.id('feedback') },
  handler: async (ctx, { feedbackId }) => {
    const row = await ctx.db.get(feedbackId)
    const user = row ? await ctx.db.get(row.userId) : null
    if (!row || !user?.email) return null
    return {
      email: user.email,
      category: row.category,
      message: row.message,
      status: row.status,
      reply: row.reply ?? null,
    }
  },
})

/** Account deletion removes feedback with everything else the person sent. */
export async function deleteFeedbackFor(ctx: MutationCtx, userId: Id<'users'>) {
  const rows = await ctx.db
    .query('feedback')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect()
  for (const row of rows) await ctx.db.delete(row._id)
}
