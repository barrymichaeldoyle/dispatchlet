import { v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import { internalAction, internalMutation, internalQuery } from './_generated/server'

/**
 * Occasional product-update emails (new features, offers such as invites): a few a year at most,
 * each with a one-click unsubscribe. The privacy policy took them on on 11 December 2026, so
 * accounts made from then get them unless they turn them off; older accounts get them only if
 * they turn them on in settings.
 *
 * Owner only, from the command line. A dry run (the default) lists who would get one:
 * `npx convex run --prod productUpdates:send '{"key":"2027-01-cards","subject":"…","paragraphs":["…"]}'`
 * then the same with `"dryRun": false`. The key makes a retry skip anyone already sent that one.
 */

type Recipient = { userId: Id<'users'>; email: string; token: string }

export const PRODUCT_UPDATES_FROM = Date.UTC(2026, 11, 11)

export function wantsProductUpdates(user: Doc<'users'>): boolean {
  return user.productUpdates ?? user._creationTime >= PRODUCT_UPDATES_FROM
}

function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(24))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** Everyone who should get a product update, each with an unsubscribe token (made if missing). */
export const prepareRecipients = internalMutation({
  args: {},
  returns: v.array(v.object({ userId: v.id('users'), email: v.string(), token: v.string() })),
  handler: async (ctx) => {
    const out: Recipient[] = []
    for (const user of await ctx.db.query('users').collect()) {
      if (!user.email || !wantsProductUpdates(user)) continue
      let token = user.unsubscribeToken
      if (!token) {
        token = newToken()
        await ctx.db.patch(user._id, { unsubscribeToken: token })
      }
      out.push({ userId: user._id, email: user.email, token })
    }
    return out
  },
})

export const send = internalAction({
  args: {
    /** Names this update, so sending it again skips anyone who already has it. */
    key: v.string(),
    subject: v.string(),
    paragraphs: v.array(v.string()),
    dryRun: v.optional(v.boolean()),
  },
  returns: v.object({ recipients: v.number(), sent: v.number(), domains: v.array(v.string()) }),
  handler: async (
    ctx,
    { key, subject, paragraphs, dryRun = true },
  ): Promise<{ recipients: number; sent: number; domains: string[] }> => {
    if (!/^[a-z0-9-]{3,60}$/.test(key))
      throw new Error('Use a key of 3–60 lower-case letters, digits or hyphens.')
    if (!subject.trim() || !paragraphs.length)
      throw new Error('Write a subject and at least one paragraph.')
    const recipients: Recipient[] = await ctx.runMutation(
      internal.productUpdates.prepareRecipients,
      {},
    )
    const domains = [...new Set(recipients.map((r) => r.email.split('@')[1] ?? ''))].sort()
    if (dryRun) return { recipients: recipients.length, sent: 0, domains }
    let sent = 0
    for (const r of recipients) {
      if (
        !(await ctx.runMutation(internal.alerts.claimOnce, {
          kind: `product-update:${key}:${r.userId}`,
        }))
      )
        continue
      await ctx.runAction(internal.email.sendProductUpdate, {
        to: r.email,
        subject,
        paragraphs,
        token: r.token,
      })
      sent++
    }
    return { recipients: recipients.length, sent, domains }
  },
})

/** The account an unsubscribe link belongs to, if any. */
export const byToken = internalQuery({
  args: { token: v.string() },
  returns: v.union(v.null(), v.object({ subscribed: v.boolean() })),
  handler: async (ctx, { token }) => {
    if (!/^[0-9a-f]{48}$/.test(token)) return null
    const user = await ctx.db
      .query('users')
      .withIndex('by_unsubscribeToken', (q) => q.eq('unsubscribeToken', token))
      .first()
    return user ? { subscribed: wantsProductUpdates(user) } : null
  },
})

export const unsubscribe = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { token }) => {
    if (!/^[0-9a-f]{48}$/.test(token)) return false
    const user = await ctx.db
      .query('users')
      .withIndex('by_unsubscribeToken', (q) => q.eq('unsubscribeToken', token))
      .first()
    if (!user) return false
    await ctx.db.patch(user._id, { productUpdates: false })
    return true
  },
})
