import { getAuthUserId } from '@convex-dev/auth/server'
import { serviceLabel } from './lib/playbook'
import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id, TableNames } from './_generated/dataModel'
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from './_generated/server'
import { scheduleNext } from './automations'
import { deleteAutomationConversation } from './automationChat'
import { deleteFeedbackFor } from './feedback'
import { deleteReferralsFor } from './referrals'
import { wantsProductUpdates } from './productUpdates'
import { isAllowlisted, isSignupOpen } from './lib/allowlist'
import { httpsUrl } from './lib/buffer'
import { decryptSecret, encryptSecret } from './lib/crypto'
import { allowanceFor } from './lib/limits'
import { isE2eUser } from './e2e'
import { analyticsId } from './lib/analytics'
import { isOwner } from './owner'

/** Who is signed in, and whether they may use the app yet (see lib/allowlist). */
export const viewer = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      email: v.union(v.string(), v.null()),
      name: v.union(v.string(), v.null()),
      /** The Buffer profile picture, https only. */
      image: v.union(v.string(), v.null()),
      bufferId: v.union(v.string(), v.null()),
      timezone: v.union(v.string(), v.null()),
      allowed: v.boolean(),
      ownKey: v.boolean(),
      /** On the paid plan: runsLeft is this month's plan runs. */
      plan: v.boolean(),
      runsLeft: v.union(v.number(), v.null()),
      /** What runsLeft counts down from: the free runs, or the plan's runs a month. */
      runsAllowed: v.number(),
      dryRunsLeft: v.union(v.number(), v.null()),
      keyInvalid: v.boolean(),
      /** The person running Dispatchlet: the side bar shows them the owner page. */
      owner: v.boolean(),
      hideSidebarEmail: v.boolean(),
      analyticsId: v.string(),
      analyticsInternal: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const user = await ctx.db.get(userId)
    if (!user) return null
    const account = await ctx.db
      .query('authAccounts')
      .withIndex('userIdAndProvider', (q) => q.eq('userId', userId).eq('provider', 'buffer'))
      .first()
    const email = user.email?.toLowerCase() ?? null
    const bufferId = account?.providerAccountId ?? null
    return {
      email,
      name: user.name ?? null,
      image: httpsUrl(user.image),
      bufferId,
      timezone: user.timezone ?? null,
      allowed: isAllowlisted(bufferId, email) || isE2eUser(email),
      ...allowanceFor(user),
      keyInvalid: Boolean(user.anthropicKeyInvalidAt),
      owner: isOwner(email),
      hideSidebarEmail: user.hideSidebarEmail ?? false,
      analyticsId: analyticsId(user._id),
      analyticsInternal: isOwner(email) || isE2eUser(email),
    }
  },
})

/** Whether anyone can sign up yet, for the sign-in page's note. */
export const signupOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => isSignupOpen(),
})

/** Whether a string is a time zone this runtime knows, such as Africa/Johannesburg. */
export function isTimeZone(value: string): boolean {
  try {
    return (
      value.length > 0 &&
      value.length < 64 &&
      new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone.length > 0
    )
  } catch {
    return false
  }
}

/**
 * Runs are scheduled in this time zone. The app fills it in from the browser on first visit.
 * Automations copy the zone when they are created, so the ones still on the old zone move with
 * it and active ones are rebooked; one set to another zone through the API keeps its own.
 */
export const setTimezone = mutation({
  args: { timezone: v.string() },
  returns: v.null(),
  handler: async (ctx, { timezone }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Not signed in')
    if (!isTimeZone(timezone)) throw new ConvexError('That is not a time zone.')
    const user = await ctx.db.get(userId)
    if (!user) throw new ConvexError('Not signed in')
    // Automations made before the zone was known were given UTC (automations.createFor).
    const before = user.timezone ?? 'UTC'
    await ctx.db.patch(userId, { timezone })
    if (before === timezone) return null
    const automations = await ctx.db
      .query('automations')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    for (const a of automations) {
      if (a.deletedAt || a.timezone !== before) continue
      await ctx.db.patch(a._id, {
        timezone,
        configurationRevision: (a.configurationRevision ?? 0) + 1,
        updatedAt: Date.now(),
      })
      if (a.status === 'active') await scheduleNext(ctx, { ...a, timezone })
    }
    return null
  },
})

/** A display preference on this account, shared across signed-in devices. */
export const setSidebarPrivacy = mutation({
  args: { hideSidebarEmail: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { hideSidebarEmail }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId || !(await ctx.db.get(userId))) throw new ConvexError('Not signed in')
    await ctx.db.patch(userId, { hideSidebarEmail })
    return null
  },
})

/** The Anthropic key a user's runs use: their own when they added one, else Dispatchlet's. */
export async function keyFor(user: Doc<'users'>): Promise<string | undefined> {
  if (user.anthropicKeyEnc) return await decryptSecret(user.anthropicKeyEnc)
  return process.env.ANTHROPIC_API_KEY
}

/** Stores the person's own Anthropic key, encrypted. An empty key removes it. */
export const setAnthropicKey = action({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Not signed in')
    const trimmed = key.trim()
    if (trimmed && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(trimmed))
      throw new ConvexError(
        'That does not look like an Anthropic API key. They start with sk-ant-.',
      )
    await ctx.runMutation(internal.users.storeKey, {
      userId,
      anthropicKeyEnc: trimmed ? await encryptSecret(trimmed) : undefined,
    })
    return null
  },
})

export const storeKey = internalMutation({
  args: { userId: v.id('users'), anthropicKeyEnc: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { userId, anthropicKeyEnc }) => {
    await ctx.db.patch(userId, { anthropicKeyEnc, anthropicKeyInvalidAt: undefined })
    return null
  },
})

/**
 * Gives an account its free allowance back (runs and dry runs). Operator only: run it from the
 * CLI, `npx convex run --prod users:resetAllowance '{"email":"…"}'`. Returns what was used before.
 */
export const resetAllowance = internalMutation({
  args: { email: v.string() },
  returns: v.object({ freeRunsUsed: v.number(), freeDryRunsUsed: v.number() }),
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('email', (q) => q.eq('email', email))
      .unique()
    if (!user) throw new ConvexError('No account with that email.')
    await ctx.db.patch(user._id, {
      freeRunsUsed: 0,
      freeDryRunsUsed: 0,
      emptyRunsGivenBack: 0,
    })
    return { freeRunsUsed: user.freeRunsUsed ?? 0, freeDryRunsUsed: user.freeDryRunsUsed ?? 0 }
  },
})

export const markKeyInvalid = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await ctx.db.patch(userId, { anthropicKeyInvalidAt: Date.now() })
    return null
  },
})

export const emailFor = internalQuery({
  args: { userId: v.id('users') },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { userId }) => (await ctx.db.get(userId))?.email ?? null,
})

/** Rows removed per purge call, well inside Convex's per-mutation read and write limits. */
export const PURGE_BATCH = 200

/**
 * Deletes everything held for a user. What the person would notice goes at once, in this
 * mutation: the account, its sign-in records and sessions, the Buffer connection and channels,
 * API tokens, webhooks, inbound hooks and push subscriptions, and every automation is stopped.
 * The bulk (runs, stories, posts, model calls, deliveries) is then removed by purgeUserData in
 * batches, as a long-lived account holds more rows than one mutation may touch.
 */
export const deleteUserData = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const deleteAll = async (rows: { _id: Id<TableNames> }[]) => {
      for (const row of rows) await ctx.db.delete(row._id)
    }
    const sessions = await ctx.db
      .query('authSessions')
      .withIndex('userId', (q) => q.eq('userId', userId))
      .collect()
    for (const session of sessions) {
      await deleteAll(
        await ctx.db
          .query('authRefreshTokens')
          .withIndex('sessionId', (q) => q.eq('sessionId', session._id))
          .collect(),
      )
    }
    await deleteAll(sessions)
    const accounts: Doc<'authAccounts'>[] = await ctx.db
      .query('authAccounts')
      .withIndex('userIdAndProvider', (q) => q.eq('userId', userId))
      .collect()
    for (const account of accounts) {
      await deleteAll(
        await ctx.db
          .query('authVerificationCodes')
          .withIndex('accountId', (q) => q.eq('accountId', account._id))
          .collect(),
      )
    }
    await deleteAll(accounts)
    await deleteAll(
      await ctx.db
        .query('bufferConnections')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .collect(),
    )
    await deleteAll(
      await ctx.db
        .query('bufferChannels')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .collect(),
    )
    // Automations stop now: schedules are cancelled and each is marked deleted, as removing one
    // does, so nothing runs or publishes while the purge works through what they made.
    const automations = await ctx.db
      .query('automations')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    await deleteFeedbackFor(ctx, userId)
    await deleteReferralsFor(ctx, userId)
    for (const a of automations) {
      if (a.scheduledFnId) await ctx.scheduler.cancel(a.scheduledFnId)
      await deleteAutomationConversation(ctx, a._id)
      await ctx.db.patch(a._id, {
        status: 'paused',
        deletedAt: a.deletedAt ?? Date.now(),
        scheduledFnId: undefined,
        nextRunAt: undefined,
        nextRunSetFor: undefined,
      })
    }
    // Anything that lets the outside world in or out goes now; a delivery left for the purge
    // finds its webhook gone and stops (webhooks.deliver).
    for (const table of ['apiTokens', 'webhooks', 'inboundHooks', 'pushSubscriptions'] as const)
      await deleteAll(
        await ctx.db
          .query(table)
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .collect(),
      )
    // A plan that would renew ends now, so a deleted account is never charged again.
    const owner = await ctx.db.get(userId)
    if (owner?.plan && owner.plan.status !== 'canceled')
      await ctx.scheduler.runAfter(0, internal.billing.cancelForDeletedAccount, {
        subscriptionId: owner.plan.subscriptionId,
      })
    // Gone at once, so signing in again during the purge makes a fresh account, not this one.
    if (owner) await ctx.db.delete(userId)
    await purgeBatch(ctx, userId)
    return null
  },
})

/** One batch of an account's purge; reschedules itself until nothing is left. */
export const purgeUserData = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await purgeBatch(ctx, userId)
    return null
  },
})

/**
 * Removes up to PURGE_BATCH of a deleted user's rows, children before the rows they belong to,
 * and schedules the next batch if the budget ran out before everything was gone.
 */
async function purgeBatch(ctx: MutationCtx, userId: Id<'users'>) {
  let budget = PURGE_BATCH
  const drop = async (rows: { _id: Id<TableNames> }[]) => {
    for (const row of rows) await ctx.db.delete(row._id)
    return rows.length
  }
  budget -= await drop(
    await ctx.db
      .query('posts')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', userId))
      .take(budget),
  )
  // Model calls made outside a run, such as writing a playbook, carry only the user.
  if (budget > 0)
    budget -= await drop(
      await ctx.db
        .query('aiCalls')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(budget),
    )
  // A run goes once its stories and model calls are gone; deleting it also ends a shared link.
  while (budget > 0) {
    const run = await ctx.db
      .query('runs')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first()
    if (!run) break
    budget -= await drop(
      await ctx.db
        .query('stories')
        .withIndex('by_run', (q) => q.eq('runId', run._id))
        .take(budget),
    )
    if (budget > 0)
      budget -= await drop(
        await ctx.db
          .query('aiCalls')
          .withIndex('by_run', (q) => q.eq('runId', run._id))
          .take(budget),
      )
    if (budget <= 0) break
    budget -= await drop([run])
  }
  while (budget > 0) {
    const automation = await ctx.db
      .query('automations')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .first()
    if (!automation) break
    budget -= await drop(
      await ctx.db
        .query('automationEdits')
        .withIndex('by_automation', (q) => q.eq('automationId', automation._id))
        .take(budget),
    )
    if (budget > 0)
      budget -= await drop(
        await ctx.db
          .query('playbookVersions')
          .withIndex('by_automation_version', (q) => q.eq('automationId', automation._id))
          .take(budget),
      )
    if (budget <= 0) break
    budget -= await drop([automation])
  }
  if (budget > 0)
    budget -= await drop(
      await ctx.db
        .query('webhookDeliveries')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(budget),
    )
  // The hourly spend stays, without the person, so deleting an account does not lower the day's cap.
  if (budget > 0) {
    const spend = await ctx.db
      .query('aiSpend')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .take(budget)
    for (const row of spend) await ctx.db.patch(row._id, { userId: undefined })
    budget -= spend.length
  }
  // Every query above came back short of its limit only if nothing is left.
  if (budget <= 0) await ctx.scheduler.runAfter(0, internal.users.purgeUserData, { userId })
}

/**
 * Delete account, from settings: revokes Dispatchlet's access at Buffer, then deletes everything.
 * Revoking is attempted first but does not block the deletion if Buffer is unreachable.
 */
export const deleteAccount = action({
  args: {},
  returns: v.object({ revoked: v.boolean() }),
  handler: async (ctx): Promise<{ revoked: boolean }> => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Not signed in')
    const connection: Doc<'bufferConnections'> | null = await ctx.runQuery(
      internal.buffer.connectionFor,
      { userId },
    )
    let revoked = false
    if (connection) {
      revoked = await ctx
        .runAction(internal.buffer.revokeGrant, {
          accessTokenEnc: connection.accessTokenEnc,
          refreshTokenEnc: connection.refreshTokenEnc,
        })
        .catch(() => false)
    }
    await ctx.runMutation(internal.users.deleteUserData, { userId })
    return { revoked }
  },
})

const EMAIL_PREFS = ['every', 'drafts', 'problems', 'never'] as const

export const setEmailPrefs = mutation({
  args: {
    prefs: v.optional(v.string()),
    emailEnabled: v.optional(v.boolean()),
    productUpdates: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, { prefs, emailEnabled, productUpdates }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Not signed in')
    if (prefs !== undefined && !(EMAIL_PREFS as readonly string[]).includes(prefs))
      throw new ConvexError('That is not one of the choices.')
    await ctx.db.patch(userId, {
      ...(prefs !== undefined ? { emailPrefs: prefs } : {}),
      ...(emailEnabled !== undefined ? { emailEnabled } : {}),
      ...(productUpdates !== undefined ? { productUpdates } : {}),
    })
    return null
  },
})

/** This month's runs, cost and posts by channel, for settings. Cost is what the AI calls cost. */
export const usage = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const user = await ctx.db.get(userId)
    if (!user) return null
    const now = new Date()
    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    const runs = (
      await ctx.db
        .query('runs')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .order('desc')
        .take(400)
    ).filter((r) => r.startedAt >= monthStart)
    const posts = await ctx.db
      .query('posts')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', userId).gt('createdAt', monthStart))
      .collect()
    const channels = await ctx.db
      .query('bufferChannels')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    const names = new Map(channels.map((c) => [c.channelId, c.name]))
    const byChannel = new Map<string, number>()
    for (const p of posts)
      if (p.bufferPostId)
        byChannel.set(
          names.get(p.channelId) ?? serviceLabel(p.service),
          (byChannel.get(names.get(p.channelId) ?? serviceLabel(p.service)) ?? 0) + 1,
        )
    return {
      month: now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      runs: runs.filter((r) => r.kind !== 'dry' && r.status !== 'skipped').length,
      dryRuns: runs.filter((r) => r.kind === 'dry').length,
      costUsd: Math.round(runs.reduce((sum, r) => sum + r.costUsd, 0) * 100) / 100,
      posts: [...byChannel].map(([channel, count]) => ({ channel, count })),
      emailPrefs: user.emailPrefs ?? 'every',
      emailEnabled: user.emailEnabled ?? true,
      productUpdates: wantsProductUpdates(user),
      ...allowanceFor(user),
    }
  },
})

/** Totals across every account, for the owner only: the numbers pricing will come from. */
export const ownerTotals = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const me = await ctx.db.get(userId)
    if (!me || !isOwner(me.email)) return null
    const now = Date.now()
    const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1)
    const users = await ctx.db.query('users').collect()
    const automations = (await ctx.db.query('automations').collect()).filter((a) => !a.deletedAt)
    const runs = (
      await ctx.db
        .query('runs')
        .withIndex('by_kind_startedAt', (q) =>
          q.eq('kind', 'scheduled').gt('startedAt', monthStart),
        )
        .collect()
    ).concat(
      await ctx.db
        .query('runs')
        .withIndex('by_kind_startedAt', (q) => q.eq('kind', 'now').gt('startedAt', monthStart))
        .collect(),
      await ctx.db
        .query('runs')
        .withIndex('by_kind_startedAt', (q) => q.eq('kind', 'dry').gt('startedAt', monthStart))
        .collect(),
    )
    const calls = await ctx.db
      .query('aiCalls')
      .withIndex('by_createdAt', (q) => q.gt('createdAt', monthStart))
      .collect()
    const posts = await ctx.db
      .query('posts')
      .withIndex('by_createdAt', (q) => q.gt('createdAt', monthStart))
      .collect()
    const done = runs.filter((r) => r.status === 'done')
    // How the ways in from outside are used (SPEC §44), for the write-up.
    const tokens = await ctx.db.query('apiTokens').collect()
    const live = tokens.filter((t) => !t.revokedAt)
    const webhooks = await ctx.db.query('webhooks').collect()
    const deliveries = await ctx.db
      .query('webhookDeliveries')
      .withIndex('by_createdAt', (q) => q.gt('createdAt', monthStart))
      .collect()
    const hooks = await ctx.db.query('inboundHooks').collect()
    const startedBy = (by: string) => runs.filter((r) => r.startedBy === by).length
    return {
      outside: {
        tokens: live.filter((t) => t.source === 'settings').length,
        assistants: live.filter((t) => t.source === 'oauth').length,
        tokensUsedThisMonth: live.filter((t) => (t.lastUsedAt ?? 0) > monthStart).length,
        runsFromApi: startedBy('api'),
        runsFromMcp: startedBy('mcp'),
        runsFromHooks: startedBy('hook'),
        webhooks: webhooks.filter((w) => w.active).length,
        deliveries: deliveries.length,
        deliveriesOk: deliveries.filter((d) => d.status === 'ok').length,
        hooks: hooks.length,
      },
      accounts: users.length,
      withKey: users.filter((u) => u.anthropicKeyEnc).length,
      automations: automations.length,
      active: automations.filter((a) => a.status === 'active').length,
      runs: runs.length,
      failed: runs.filter((r) => r.status === 'failed').length,
      costUsd: Math.round(calls.reduce((sum, c) => sum + c.costUsd, 0) * 100) / 100,
      costPerRunUsd: done.length
        ? Math.round((done.reduce((s, r) => s + r.costUsd, 0) / done.length) * 1000) / 1000
        : 0,
      posts: posts.filter((p) => p.bufferPostId).length,
      sent: posts.filter((p) => p.status === 'sent').length,
    }
  },
})
