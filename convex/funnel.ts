import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction, internalQuery, type MutationCtx } from './_generated/server'
import { serverEvent } from './lib/serverEvents'

/**
 * Product funnel events (signed up → Buffer connected → playbook → activated → runs), sent to
 * PostHog as counts only: the shared server distinct id, no account id, email or name, so they fit
 * the privacy policy's promise. Who got how far comes from `report` below, read from the database.
 * Mutations cannot fetch, so they schedule the send.
 */
export type FunnelEvent =
  | 'signed_up'
  | 'buffer_connected'
  | 'playbook_created'
  | 'automation_activated'
  | 'run_finished'
  | 'free_runs_used_up'
  | 'subscribed'
  | 'plan_ended'
  | 'referral_joined'
  | 'referral_earned'

type Properties = Record<string, string | number | boolean | null | undefined>

export async function funnelEvent(
  ctx: MutationCtx,
  event: FunnelEvent,
  properties: Properties = {},
): Promise<void> {
  const defined = Object.fromEntries(
    Object.entries(properties).filter(([, value]) => value !== undefined),
  )
  await ctx.scheduler.runAfter(0, internal.funnel.send, { event, properties: defined })
}

export const send = internalAction({
  args: { event: v.string(), properties: v.record(v.string(), v.any()) },
  returns: v.null(),
  handler: async (_ctx, { event, properties }) => {
    await serverEvent(event, properties)
    return null
  },
})

const day = (ms: number | undefined) => (ms ? new Date(ms).toISOString().slice(0, 10) : null)

/**
 * How far each account got, newest first. Operator only:
 * `npx convex run --prod funnel:report`. Shows the email's domain, never the address.
 */
export const report = internalQuery({
  args: {},
  returns: v.any(),
  handler: async (ctx) => {
    const users = await ctx.db.query('users').order('desc').collect()
    const accounts = await Promise.all(
      users.map(async (user) => {
        const connected = await ctx.db
          .query('bufferConnections')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .first()
        const automations = (
          await ctx.db
            .query('automations')
            .withIndex('by_user', (q) => q.eq('userId', user._id))
            .collect()
        ).filter((a) => !a.deletedAt)
        const runs = await ctx.db
          .query('runs')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect()
        const real = runs.filter((r) => r.kind !== 'dry')
        return {
          id: user._id,
          domain: user.email?.split('@')[1] ?? null,
          signedUp: day(user._creationTime),
          bufferConnected: Boolean(connected),
          firstPlaybook: day(user.firstPlaybookAt),
          automations: automations.length,
          active: automations.filter((a) => a.status === 'active').length,
          dryRuns: runs.length - real.length,
          runs: real.filter((r) => r.status !== 'skipped').length,
          skipped: real.filter((r) => r.status === 'skipped').length,
          failed: real.filter((r) => r.status === 'failed').length,
          emptyRuns: real.filter((r) => r.status === 'done' && !r.found).length,
          posted: real.reduce((sum, r) => sum + (r.posted ?? 0), 0),
          lastRun: day(Math.max(0, ...runs.map((r) => r.startedAt))),
          freeRunsUsed: user.freeRunsUsed ?? 0,
        }
      }),
    )
    const count = (test: (a: (typeof accounts)[number]) => boolean) => accounts.filter(test).length
    return {
      funnel: {
        signedUp: accounts.length,
        bufferConnected: count((a) => a.bufferConnected),
        playbook: count((a) => a.firstPlaybook !== null),
        ranOnce: count((a) => a.runs > 0),
        posted: count((a) => a.posted > 0),
        activeNow: count((a) => a.active > 0),
      },
      accounts,
    }
  },
})
