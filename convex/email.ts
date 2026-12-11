import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'
import { planRunsPerMonth } from './lib/limits'

const FROM = 'Barry at Dispatchlet <barry@dispatchlet.com>'
const RESEND = 'https://api.resend.com'

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const MUTED = 'color:#6a6a66'
const PRIVACY = `<a href="https://dispatchlet.com/privacy" style="${MUTED}">privacy policy</a>`

function html(paragraphs: string[], footer: string): string {
  const body = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font:15px/1.55 system-ui,sans-serif;color:#1a1a1a">${p}</p>`,
    )
    .join('')
  return `<div style="max-width:560px;padding:24px">${body}<p style="margin:24px 0 0;font:13px/1.5 system-ui,sans-serif;${MUTED}">${footer}</p></div>`
}

type Message = {
  from: string
  to: string
  subject: string
  text: string
  html: string
  headers: Record<string, string>
}

export function reauthMessage(email: string): Message {
  const reconnect = 'https://dispatchlet.com/app'
  const reason = 'You got this because you use Dispatchlet with your Buffer account.'
  return {
    from: FROM,
    to: email,
    subject: 'Dispatchlet lost access to Buffer',
    text: `Buffer stopped accepting Dispatchlet's access to your account, so Dispatchlet can't post for you until you reconnect.\n\nReconnect here: ${reconnect}\n\nBarry\n\n${reason}\nPrivacy policy: https://dispatchlet.com/privacy\n`,
    html: html(
      [
        'Buffer stopped accepting Dispatchlet’s access to your account, so Dispatchlet can’t post for you until you reconnect.',
        `<a href="${reconnect}" style="color:#0f6e56">Reconnect Buffer</a>`,
        'Barry',
      ],
      `${escapeHtml(reason)} Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

const ERROR_TRACKING = 'https://eu.posthog.com/project/307692/error_tracking'

/** To the owner when PostHog reports a new or reopened error. Says nothing from the request. */
export function errorAlertMessage(to: string): Message {
  return {
    from: FROM,
    to,
    subject: 'New error on Dispatchlet',
    text: `PostHog reported a new or reopened error on dispatchlet.com.\n\nOpen error tracking: ${ERROR_TRACKING}\n`,
    html: html(
      [
        'PostHog reported a new or reopened error on dispatchlet.com.',
        `<a href="${ERROR_TRACKING}" style="color:#0f6e56">Open error tracking</a>`,
      ],
      'Sent at most once every 10 minutes.',
    ),
    headers: {},
  }
}

const APP = 'https://dispatchlet.com/app'
const LINK = 'color:#0f6e56'

type DigestPost = {
  channelName: string
  text: string
  status: string
  approveToken: string | null
  externalLink: string | null
}

/** After a run with posts: what went where, with an approve link for each draft. */
export function digestMessage(
  to: string,
  run: { automationName: string; automationId: string; note: string },
  posts: DigestPost[],
): Message {
  const site = process.env.CONVEX_SITE_URL
  const runUrl = `${APP}/a/${run.automationId}`
  const drafts = posts.filter((p) => p.approveToken)
  const subject = drafts.length
    ? `${drafts.length} ${drafts.length === 1 ? 'draft' : 'drafts'} to approve from ${run.automationName}`
    : `${posts.length} ${posts.length === 1 ? 'post' : 'posts'} from ${run.automationName}`
  const textPosts = posts
    .map((p) => {
      const line = `${p.channelName}, ${p.status}:\n${p.text}`
      return p.approveToken ? `${line}\nApprove: ${site}/approve?token=${p.approveToken}` : line
    })
    .join('\n\n')
  const htmlPosts = posts.map((p) => {
    const body = `<strong>${escapeHtml(p.channelName)}</strong>, ${escapeHtml(p.status)}.<br>${escapeHtml(p.text).replaceAll('\n', '<br>')}`
    return p.approveToken
      ? `${body}<br><a href="${site}/approve?token=${p.approveToken}" style="${LINK}">Approve and schedule</a>`
      : body
  })
  return {
    from: FROM,
    to,
    subject,
    text: `${run.note}\n\n${textPosts}\n\nSee the run: ${runUrl}\n\nBarry\n\nPrivacy policy: https://dispatchlet.com/privacy\n`,
    html: html(
      [
        escapeHtml(run.note),
        ...htmlPosts,
        `<a href="${runUrl}" style="${LINK}">See the run</a>`,
        'Barry',
      ],
      `You get this after runs that create posts; choose which in settings. Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export function pausedMessage(to: string, automationName: string, automationId: string): Message {
  const url = `${APP}/a/${automationId}`
  return {
    from: FROM,
    to,
    subject: `${automationName} is paused after 3 failed runs`,
    text: `${automationName} failed three runs in a row, so Dispatchlet paused it. The run log says what went wrong.\n\n${url}\n\nBarry\n`,
    html: html(
      [
        `${escapeHtml(automationName)} failed three runs in a row, so Dispatchlet paused it. The run log says what went wrong.`,
        `<a href="${url}" style="${LINK}">Open the automation</a>`,
        'Barry',
      ],
      `Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export function runFailedMessage(
  to: string,
  automationName: string,
  automationId: string,
  reason: string,
): Message {
  const url = `${APP}/a/${automationId}`
  return {
    from: FROM,
    to,
    subject: `A run of ${automationName} failed`,
    text: `A run of ${automationName} failed: ${reason}\n\nThe next run is still booked. Two more failures in a row would pause it.\n\n${url}\n\nBarry\n`,
    html: html(
      [
        `A run of ${escapeHtml(automationName)} failed: ${escapeHtml(reason)}`,
        'The next run is still booked. Two more failures in a row would pause it.',
        `<a href="${url}" style="${LINK}">Open the run log</a>`,
        'Barry',
      ],
      `Sent on the first failure only. Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export function runsUsedUpMessage(to: string, plan = false): Message {
  const lead = plan
    ? 'This month’s runs on your Dispatchlet plan are used up, so scheduled runs are skipped until they come back next month. Add your own Anthropic key in settings if you need more before then.'
    : `Your free runs on Dispatchlet are used up, so scheduled runs are skipped from now on. Subscribe in settings for ${planRunsPerMonth()} runs a month ($12, or $120 a year), or add your own Anthropic key.`
  return {
    from: FROM,
    to,
    subject: plan ? 'This month’s runs are used up' : 'Your free runs are used up',
    text: `${lead}\n\n${APP}/settings\n\nBarry\n`,
    html: html(
      [lead, `<a href="${APP}/settings" style="${LINK}">Open settings</a>`, 'Barry'],
      `Sent once${plan ? ' a month' : ''}. Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

/** A deployment whose site runs on this machine, such as the dev backend behind localhost:3131. */
function isLocalSite(): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(process.env.SITE_URL ?? '')
}

/**
 * Sends through Resend and returns whether it did. Without a key it throws, so a missing key on
 * the live site is an error people see; a local dev backend logs and skips instead, since e2e
 * runs there send confirmation emails nobody needs.
 */
async function resend(path: string, body: unknown): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    if (isLocalSite()) {
      console.log(`No RESEND_API_KEY on this local deployment; skipped ${path}.`)
      return false
    }
    throw new Error('RESEND_API_KEY is not set; no email was sent')
  }
  const res = await fetch(`${RESEND}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new Error(`Resend ${path} failed: ${res.status} ${await res.text()}`)
  }
  return true
}

/** The owner's error alert. `ALERT_EMAIL` overrides the default inbox. */
export const sendErrorAlert = internalAction({
  args: {},
  returns: v.null(),
  handler: async () => {
    await resend('/emails', errorAlertMessage(process.env.ALERT_EMAIL ?? 'barry@dispatchlet.com'))
    return null
  },
})

/** Sent once when Buffer stops accepting a user's grant (buffer.releaseRefresh). */
export const sendReauth = internalAction({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const email = await ctx.runQuery(internal.users.emailFor, { userId })
    if (!email) return null
    await resend('/emails', reauthMessage(email))
    return null
  },
})

export const sendDigest = internalAction({
  args: { runId: v.id('runs') },
  returns: v.null(),
  handler: async (ctx, { runId }) => {
    const digest = await ctx.runQuery(internal.approvals.digestFor, { runId })
    if (!digest?.email || !digest.posts.length) return null
    await resend('/emails', digestMessage(digest.email, digest.run, digest.posts))
    return null
  },
})

export const sendRunFailed = internalAction({
  args: { runId: v.id('runs') },
  returns: v.null(),
  handler: async (ctx, { runId }) => {
    const digest = await ctx.runQuery(internal.approvals.digestFor, { runId })
    if (!digest?.email) return null
    await resend(
      '/emails',
      runFailedMessage(
        digest.email,
        digest.run.automationName,
        digest.run.automationId,
        digest.run.note,
      ),
    )
    return null
  },
})

export function webhookDisabledMessage(to: string, url: string): Message {
  const settings = `${APP}/settings`
  return {
    from: FROM,
    to,
    subject: 'A Dispatchlet webhook was switched off',
    text: `Deliveries to ${url} failed ten times in a row, so Dispatchlet switched that webhook off. Turn it back on in settings once the receiver is fixed.\n\n${settings}\n\nBarry\n`,
    html: html(
      [
        `Deliveries to ${escapeHtml(url)} failed ten times in a row, so Dispatchlet switched that webhook off. Turn it back on in settings once the receiver is fixed.`,
        `<a href="${settings}" style="${LINK}">Open settings</a>`,
        'Barry',
      ],
      `Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export const sendWebhookDisabled = internalAction({
  args: { userId: v.id('users'), url: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, url }) => {
    const email = await ctx.runQuery(internal.users.emailFor, { userId })
    if (!email) return null
    await resend('/emails', webhookDisabledMessage(email, url))
    return null
  },
})

export const sendPaused = internalAction({
  args: { userId: v.id('users'), automationId: v.id('automations') },
  returns: v.null(),
  handler: async (ctx, { userId, automationId }) => {
    const email = await ctx.runQuery(internal.users.emailFor, { userId })
    const name = await ctx.runQuery(internal.approvals.automationName, { automationId })
    if (!email) return null
    await resend('/emails', pausedMessage(email, name, automationId))
    return null
  },
})

/** Once per account, when a scheduled run is first skipped for lack of free runs. */
export const sendRunsUsedUp = internalAction({
  /** `once` names what the email is about: the account, or the account and plan month. */
  args: { userId: v.id('users'), once: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { userId, once }) => {
    const key = once ?? `${userId}`
    if (!(await ctx.runMutation(internal.alerts.claimOnce, { kind: `runs-used-up:${key}` })))
      return null
    const email = await ctx.runQuery(internal.users.emailFor, { userId })
    if (!email) return null
    await resend('/emails', runsUsedUpMessage(email, key !== `${userId}`))
    return null
  },
})

const FEEDBACK_SUBJECTS: Record<string, string> = {
  done: 'What you asked for is in Dispatchlet',
  planned: 'Your feedback is planned',
  reviewing: 'I’m looking into your feedback',
  declined: 'About your Dispatchlet feedback',
  new: 'About your Dispatchlet feedback',
}

/** To someone whose feedback the owner answered: what they said, the answer, any thanks runs. */
export function feedbackAnswerMessage(
  to: string,
  item: { category: string; message: string; status: string; reply: string | null },
  addedRuns: number,
): Message {
  const url = `${APP}?feedback=1`
  const subject =
    item.status === 'done' && item.category === 'bug'
      ? 'The problem you reported is fixed'
      : (FEEDBACK_SUBJECTS[item.status] ?? FEEDBACK_SUBJECTS.new)
  const quote = item.message.length > 400 ? `${item.message.slice(0, 400)}…` : item.message
  const gift = addedRuns
    ? `As thanks, I’ve added ${addedRuns} free ${addedRuns === 1 ? 'run' : 'runs'} to your account. They are used after your other runs and don’t expire.`
    : null
  const reason = 'You got this because you sent feedback from Dispatchlet.'
  return {
    from: FROM,
    to,
    subject,
    text: [
      `You wrote:\n"${quote}"`,
      item.reply,
      gift,
      `See all your feedback: ${url}`,
      'Barry',
      `${reason}\nPrivacy policy: https://dispatchlet.com/privacy`,
    ]
      .filter(Boolean)
      .join('\n\n')
      .concat('\n'),
    html: html(
      [
        `You wrote:<br><span style="${MUTED}">“${escapeHtml(quote).replaceAll('\n', '<br>')}”</span>`,
        ...(item.reply ? [escapeHtml(item.reply).replaceAll('\n', '<br>')] : []),
        ...(gift ? [escapeHtml(gift)] : []),
        `<a href="${url}" style="${LINK}">See all your feedback</a>`,
        'Barry',
      ],
      `${escapeHtml(reason)} Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export const sendFeedbackAnswer = internalAction({
  args: { feedbackId: v.id('feedback'), addedRuns: v.number() },
  returns: v.null(),
  handler: async (ctx, { feedbackId, addedRuns }) => {
    const item = await ctx.runQuery(internal.feedback.forAnswerEmail, { feedbackId })
    if (!item) return null
    await resend('/emails', feedbackAnswerMessage(item.email, item, addedRuns))
    return null
  },
})

/** To a referrer when a friend they invited starts their free month. */
export function referralStartedMessage(
  to: string,
  friendName: string | null,
  months: number,
): Message {
  const who = friendName ?? 'A friend you invited'
  const url = `${APP}/settings#invite`
  const earn = months === 2 ? 'two free months' : 'a free month'
  const body = `${who} just started their free month of Dispatchlet through your invite. When they pay for their first month, you get ${earn}.`
  return {
    from: FROM,
    to,
    subject: `${who} joined Dispatchlet through your invite`,
    text: `${body}\n\nYour invites: ${url}\n\nBarry\n`,
    html: html(
      [escapeHtml(body), `<a href="${url}" style="${LINK}">See your invites</a>`, 'Barry'],
      `You got this because you invited someone to Dispatchlet. Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

/** To a referrer when their months are given. */
export function referralEarnedMessage(
  to: string,
  months: number,
  how: 'subscription' | 'runs' | 'owner',
): Message {
  const span = months === 1 ? 'a free month' : `${months} free months`
  const detail =
    how === 'runs'
      ? `I’ve added ${planRunsPerMonth() * months} runs to your account, and headline cards are on for ${months === 1 ? 'the next month' : `the next ${months} months`}. The runs don’t expire.`
      : how === 'subscription'
        ? `Your next renewal has moved on by ${months === 1 ? 'a month' : `${months} months`}, so you won’t be charged for it.`
        : `I’ll move your next renewal on by ${months === 1 ? 'a month' : `${months} months`} in the next day or so, so you won’t be charged for it.`
  const url = `${APP}/settings#invite`
  const body = `A friend you invited has paid for their first month, so you’ve earned ${span}. Thank you for spreading the word.`
  return {
    from: FROM,
    to,
    subject: `You earned ${span} of Dispatchlet`,
    text: `${body}\n\n${detail}\n\nYour invites: ${url}\n\nBarry\n`,
    html: html(
      [
        escapeHtml(body),
        escapeHtml(detail),
        `<a href="${url}" style="${LINK}">See your invites</a>`,
        'Barry',
      ],
      `You got this because you invited someone to Dispatchlet. Read the ${PRIVACY}.`,
    ),
    headers: {},
  }
}

export const sendReferralStarted = internalAction({
  args: {
    referrerId: v.id('users'),
    friendName: v.union(v.string(), v.null()),
    months: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { referrerId, friendName, months }) => {
    const email = await ctx.runQuery(internal.users.emailFor, { userId: referrerId })
    if (!email) return null
    await resend('/emails', referralStartedMessage(email, friendName, months))
    return null
  },
})

export const sendReferralEarned = internalAction({
  args: {
    to: v.string(),
    months: v.number(),
    how: v.union(v.literal('subscription'), v.literal('runs'), v.literal('owner')),
  },
  returns: v.null(),
  handler: async (_ctx, { to, months, how }) => {
    await resend('/emails', referralEarnedMessage(to, months, how))
    return null
  },
})

/** An occasional product update, with a one-click unsubscribe (RFC 8058) and a link in the footer. */
export function productUpdateMessage(
  to: string,
  subject: string,
  paragraphs: string[],
  token: string,
): Message {
  const unsubscribe = `${process.env.CONVEX_SITE_URL}/email/unsubscribe?token=${token}`
  const settings = `${APP}/settings#notifications`
  const reason = 'You got this because product updates are on for your Dispatchlet account.'
  return {
    from: FROM,
    to,
    subject,
    text: `${paragraphs.join('\n\n')}\n\nBarry\n\n${reason}\nUnsubscribe: ${unsubscribe}\nOr change it in settings: ${settings}\nPrivacy policy: https://dispatchlet.com/privacy\n`,
    html: html(
      [...paragraphs.map((p) => escapeHtml(p).replaceAll('\n', '<br>')), 'Barry'],
      `${escapeHtml(reason)} <a href="${unsubscribe}" style="${MUTED}">Unsubscribe</a> or change it in <a href="${settings}" style="${MUTED}">settings</a>. Read the ${PRIVACY}.`,
    ),
    headers: {
      'List-Unsubscribe': `<${unsubscribe}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  }
}

export const sendProductUpdate = internalAction({
  args: {
    to: v.string(),
    subject: v.string(),
    paragraphs: v.array(v.string()),
    token: v.string(),
  },
  returns: v.null(),
  handler: async (_ctx, { to, subject, paragraphs, token }) => {
    await resend('/emails', productUpdateMessage(to, subject, paragraphs, token))
    return null
  },
})

/** To the owner, for things that need a person: the spend cap, mostly. */
export const sendOwnerNote = internalAction({
  args: { subject: v.string(), body: v.string() },
  returns: v.null(),
  handler: async (_ctx, { subject, body }) => {
    const to = process.env.ALERT_EMAIL ?? 'barry@dispatchlet.com'
    await resend('/emails', {
      from: FROM,
      to,
      subject,
      text: `${body}\n`,
      html: html([escapeHtml(body)], 'From Dispatchlet.'),
      headers: {},
    })
    return null
  },
})
