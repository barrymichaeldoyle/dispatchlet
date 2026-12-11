import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v, type Infer } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server'
import { isTextService } from './buffer'
import { RESEARCH_MODES, type ResearchMode } from './lib/ai/research'
import { SetupAnswers, type Service } from './lib/ai/setup'
import { SERVICE_LIMITS } from './lib/ai/write'
import {
  allowanceFor,
  automationCap,
  cardsAllowed,
  generationsPerDay,
  outOfRunsMessage,
  runsPerMinute,
  scheduleSpreadMinutes,
} from './lib/limits'
import { Playbook, parsePlaybook, renderPlaybook, serviceLabel } from './lib/playbook'
import { MAX_PLANNED_STORIES, normalPlan, planProblem, type PublicationPlan } from './lib/plan'
import { nextRunAt, type Cadence } from './lib/schedule'
import {
  cadenceValidator,
  postingModeValidator,
  publicationPlanValidator,
  researchModeValidator,
  setupValidator,
} from './schema'
import { draftName } from './lib/draftName'
import { take } from './api/rate'
import {
  cardDesignValidator,
  DEFAULT_CARD_DESIGN,
  designProblem,
  type CardDesign,
} from './lib/cardDesign'
import { funnelEvent } from './funnel'

/**
 * Counts one playbook generation for a person on Dispatchlet's key and refuses past the daily cap.
 * Someone with their own key pays for it, so they are not counted.
 */
async function claimGeneration(ctx: MutationCtx, user: Doc<'users'>): Promise<void> {
  if (allowanceFor(user).ownKey) return
  const day = new Date().toISOString().slice(0, 10)
  const used = user.generationDay === day ? (user.generationsToday ?? 0) : 0
  if (used >= generationsPerDay())
    throw new ConvexError(
      'No playbook generations left today. Try again tomorrow, or add your own Anthropic key.',
    )
  await ctx.db.patch(user._id, { generationDay: day, generationsToday: used + 1 })
}

/** The longest playbook text accepted, so a huge playbook cannot inflate every run's prompt. */
export const MAX_PLAYBOOK_CHARS = 20_000
export const MAX_STORIES_PER_RUN = 3

export async function viewerId(ctx: QueryCtx | MutationCtx): Promise<Id<'users'>> {
  const userId = await getAuthUserId(ctx)
  if (!userId) throw new ConvexError('Not signed in')
  return userId
}

/** The automation, if it is the signed-in person's and not deleted. */
export async function ownAutomation(
  ctx: QueryCtx | MutationCtx,
  id: Id<'automations'>,
): Promise<Doc<'automations'>> {
  return await automationOf(ctx, await viewerId(ctx), id)
}

/** The automation, if it belongs to the given person and is not deleted. The API's version. */
export async function automationOf(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
): Promise<Doc<'automations'>> {
  const automation = await ctx.db.get(id)
  if (!automation || automation.userId !== userId || automation.deletedAt)
    throw new ConvexError('Automation not found')
  return automation
}

const MINUTE = 60_000

/**
 * The time a run actually starts. Runs keep their set time unless that minute already holds
 * `runsPerMinute()` others; then the run takes the next minute with room, up to
 * `scheduleSpreadMinutes()` later, so a popular time like 08:00 doesn't send every run to the AI
 * at once. Within a minute, runs are spaced evenly. Exported for tests.
 *
 * Later (SPEC §41.2): once paid plans exist, paid automations keep their minute and a free one
 * is the run that moves.
 */
export async function spreadStart(
  ctx: MutationCtx,
  self: Id<'automations'>,
  wanted: number,
): Promise<number> {
  const perMinute = Math.max(1, runsPerMinute())
  const spread = scheduleSpreadMinutes()
  const booked = await ctx.db
    .query('automations')
    .withIndex('by_nextRunAt', (q) =>
      q.gte('nextRunAt', wanted).lt('nextRunAt', wanted + (spread + 1) * MINUTE),
    )
    .collect()
  const others = booked.filter((a) => a._id !== self && a.status === 'active')
  for (let minute = 0; minute <= spread; minute++) {
    const from = wanted + minute * MINUTE
    const taken = others.filter((a) => a.nextRunAt! >= from && a.nextRunAt! < from + MINUTE).length
    if (taken < perMinute) return from + Math.round((taken * MINUTE) / perMinute)
  }
  return wanted + spread * MINUTE
}

/**
 * Books the next run in the user's zone and remembers the scheduled function so a pause or an
 * edit can cancel it. Only active automations are booked.
 */
export async function scheduleNext(
  ctx: MutationCtx,
  automation: Doc<'automations'>,
  after = Date.now(),
) {
  if (automation.scheduledFnId) await ctx.scheduler.cancel(automation.scheduledFnId)
  if (automation.status !== 'active') {
    await ctx.db.patch(automation._id, {
      scheduledFnId: undefined,
      nextRunAt: undefined,
      nextRunSetFor: undefined,
    })
    return
  }
  const wanted = nextRunAt(automation.cadence as Cadence, automation.timezone, after)
  const at = await spreadStart(ctx, automation._id, wanted)
  const scheduledFnId = await ctx.scheduler.runAt(at, internal.runs.start, {
    automationId: automation._id,
  })
  await ctx.db.patch(automation._id, {
    scheduledFnId,
    nextRunAt: at,
    nextRunSetFor: wanted,
    updatedAt: Date.now(),
  })
}

/** Starts an automation from the setup answers and the chosen channels; the playbook follows. */
export const create = mutation({
  args: { setup: setupValidator, channelIds: v.array(v.string()) },
  returns: v.id('automations'),
  handler: async (ctx, args) => await createFor(ctx, await viewerId(ctx), args),
})

export async function createFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  args: { setup: Infer<typeof setupValidator>; channelIds: string[] },
): Promise<Id<'automations'>> {
  {
    const user = await ctx.db.get(userId)
    if (!user) throw new ConvexError('Not signed in')
    const live = (
      await ctx.db
        .query('automations')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .collect()
    ).filter((a) => !a.deletedAt)
    if (live.length >= automationCap())
      throw new ConvexError(`${automationCap()} automations is the limit. Delete one first.`)
    await claimGeneration(ctx, user)
    const channels = await ctx.db
      .query('bufferChannels')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    const chosen = channels.filter(
      (c) => args.channelIds.includes(c.channelId) && isTextService(c.service),
    )
    if (!chosen.length) throw new ConvexError('Pick at least one channel')
    const setup = SetupAnswers.parse({
      ...args.setup,
      services: [...new Set(chosen.map((c) => c.service as Service))],
    })
    const now = Date.now()
    const id = await ctx.db.insert('automations', {
      userId,
      name: draftName(setup.research),
      status: 'generating',
      setup,
      channelIds: chosen.map((c) => c.channelId),
      cadence: setup.cadence,
      timezone: user.timezone ?? 'UTC',
      postingMode: setup.postingMode,
      maxPostsPerRun: setup.maxStories,
      createdAt: now,
      updatedAt: now,
    })
    await ctx.scheduler.runAfter(0, internal.playbooks.generate, { automationId: id })
    return id
  }
}

/** Longer than any playbook generation can take: an action is stopped after ten minutes. */
const GENERATION_STALE_AFTER = 15 * 60_000

/** Asks for the playbook again, from the same answers. Keeps earlier versions. */
export const regenerate = mutation({
  args: { id: v.id('automations') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const automation = await ownAutomation(ctx, id)
    // A generation whose action died never comes back; after a while it may be asked for again.
    if (
      automation.status === 'generating' &&
      automation.updatedAt > Date.now() - GENERATION_STALE_AFTER
    )
      return null
    const user = await ctx.db.get(automation.userId)
    if (user) await claimGeneration(ctx, user)
    await ctx.db.patch(id, {
      status: 'generating',
      generationError: undefined,
      updatedAt: Date.now(),
    })
    await ctx.scheduler.runAfter(0, internal.playbooks.generate, { automationId: id })
    return null
  },
})

const automationSummary = v.object({
  _id: v.id('automations'),
  name: v.string(),
  status: v.string(),
  cadence: cadenceValidator,
  timezone: v.string(),
  postingMode: v.string(),
  maxPostsPerRun: v.number(),
  publicationPlan: v.union(publicationPlanValidator, v.null()),
  researchMode: researchModeValidator,
  channelIds: v.array(v.string()),
  nextRunAt: v.union(v.number(), v.null()),
  lastRunAt: v.union(v.number(), v.null()),
  generationError: v.union(v.string(), v.null()),
  version: v.number(),
})

function summary(a: Doc<'automations'>, version: number) {
  return {
    _id: a._id,
    name: a.name,
    status: a.status,
    cadence: a.cadence,
    timezone: a.timezone,
    postingMode: a.postingMode,
    maxPostsPerRun: a.maxPostsPerRun,
    publicationPlan: a.publicationPlan ?? null,
    researchMode: a.researchMode ?? 'recent',
    channelIds: a.channelIds,
    // The time the person set; a busy minute may start it a little later (spreadStart).
    nextRunAt: a.nextRunSetFor ?? a.nextRunAt ?? null,
    lastRunAt: a.lastRunAt ?? null,
    generationError: a.generationError ?? null,
    version,
  }
}

async function latestVersion(ctx: QueryCtx | MutationCtx, automationId: Id<'automations'>) {
  return await ctx.db
    .query('playbookVersions')
    .withIndex('by_automation_version', (q) => q.eq('automationId', automationId))
    .order('desc')
    .first()
}

export const list = query({
  args: {},
  returns: v.array(automationSummary),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return []
    return await listFor(ctx, userId)
  },
})

export async function listFor(ctx: QueryCtx, userId: Id<'users'>) {
  {
    const rows = await ctx.db
      .query('automations')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .order('desc')
      .collect()
    const out = []
    for (const a of rows) {
      if (a.deletedAt) continue
      const version = await latestVersion(ctx, a._id)
      out.push(summary(a, version?.version ?? 0))
    }
    return out
  }
}

/** One automation with its latest playbook and the channels it posts to. */
export const get = query({
  args: { id: v.id('automations') },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    return await getFor(ctx, userId, id)
  },
})

export async function getFor(ctx: QueryCtx, userId: Id<'users'>, id: Id<'automations'>) {
  {
    const a = await ctx.db.get(id)
    if (!a || a.userId !== userId || a.deletedAt) return null
    const version = await latestVersion(ctx, id)
    const channels = await ctx.db
      .query('bufferChannels')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    const user = await ctx.db.get(userId)
    return {
      ...summary(a, version?.version ?? 0),
      setup: a.setup,
      /** Configuration revision, for reviewed change proposals and undo. */
      revision: a.configurationRevision ?? 0,
      playbook: version ? (version.playbook as Playbook) : null,
      text: version?.text ?? null,
      playbookCreatedBy: version?.createdBy ?? null,
      channels: channels
        .filter((c) => a.channelIds.includes(c.channelId))
        .map((c) => ({
          channelId: c.channelId,
          service: c.service,
          name: c.name,
          usable: c.usable,
          problem: c.problem ?? null,
        })),
      allowance: user ? allowanceFor(user) : null,
      /** Whether real posts may carry headline cards (the paid plan); previews are free. */
      cardsAllowed: user ? cardsAllowed(user) : false,
      /** How its headline cards look, with the logo's address for showing it. */
      cardDesign: (a.cardDesign ?? DEFAULT_CARD_DESIGN) as CardDesign,
      /** False until the person saves a design, so the card tab can offer themes to start from. */
      cardDesignSaved: Boolean(a.cardDesign),
      cardLogoUrl: a.cardDesign?.logo ? await ctx.storage.getUrl(a.cardDesign.logo) : null,
      /** Sources that would not open on recent runs, for the page to suggest removing. */
      failingSources: (a.sourceIssues ?? [])
        .filter((i) => !i.dismissed && i.failures >= SOURCE_FAILURES_TO_FLAG)
        .map((i) => ({ host: i.host, failures: i.failures })),
    }
  }
}

/** Saves an edited playbook as a new version. The text is the source; it must parse. */
export const savePlaybook = mutation({
  args: { id: v.id('automations'), text: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), version: v.number() }),
    v.object({ ok: v.literal(false), line: v.number(), message: v.string() }),
  ),
  handler: async (ctx, { id, text }) => await savePlaybookFor(ctx, await viewerId(ctx), id, text),
})

export async function savePlaybookFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
  text: string,
): Promise<{ ok: true; version: number } | { ok: false; line: number; message: string }> {
  {
    const automation = await automationOf(ctx, userId, id)
    if (text.length > MAX_PLAYBOOK_CHARS)
      return {
        ok: false as const,
        line: 1,
        message: `A playbook can be up to ${MAX_PLAYBOOK_CHARS.toLocaleString('en-US')} characters.`,
      }
    const parsed = parsePlaybook(text)
    if (!parsed.ok) return parsed
    const latest = await latestVersion(ctx, id)
    const version = (latest?.version ?? 0) + 1
    const versionId = await ctx.db.insert('playbookVersions', {
      automationId: id,
      version,
      playbook: parsed.playbook,
      text: renderPlaybook(parsed.playbook),
      createdBy: 'user',
      createdAt: Date.now(),
    })
    await ctx.db.patch(id, {
      playbookVersionId: versionId,
      name: parsed.playbook.name,
      configurationRevision: (automation.configurationRevision ?? 0) + 1,
      updatedAt: Date.now(),
    })
    return { ok: true as const, version }
  }
}

/** Stores a generated playbook as the next version and marks the automation ready. */
export const storeGenerated = internalMutation({
  args: { automationId: v.id('automations'), playbook: v.any(), error: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { automationId, playbook, error }) => {
    const automation = await ctx.db.get(automationId)
    if (!automation) return null
    // An automation that was on before "Write it again" stays on, whatever the outcome. Its
    // scheduled run may have come and gone while it was generating, so it is booked again.
    const wasActive = automation.status === 'generating' && !!automation.scheduledFnId
    if (error || !playbook) {
      const status = !automation.playbookVersionId ? 'failed' : wasActive ? 'active' : 'ready'
      await ctx.db.patch(automationId, {
        status,
        generationError: error ?? 'No playbook came back.',
        updatedAt: Date.now(),
      })
      if (status === 'active') await scheduleNext(ctx, { ...automation, status })
      return null
    }
    const checked = Playbook.parse(playbook)
    const latest = await latestVersion(ctx, automationId)
    const versionId = await ctx.db.insert('playbookVersions', {
      automationId,
      version: (latest?.version ?? 0) + 1,
      playbook: checked,
      text: renderPlaybook(checked),
      createdBy: 'ai',
      createdAt: Date.now(),
    })
    await ctx.db.patch(automationId, {
      status: wasActive ? 'active' : 'ready',
      name: checked.name,
      playbookVersionId: versionId,
      generationError: undefined,
      configurationRevision: (automation.configurationRevision ?? 0) + 1,
      updatedAt: Date.now(),
    })
    if (wasActive) await scheduleNext(ctx, { ...automation, status: 'active' })
    const user = await ctx.db.get(automation.userId)
    if (user && !user.firstPlaybookAt) {
      await ctx.db.patch(user._id, { firstPlaybookAt: Date.now() })
      await funnelEvent(ctx, 'playbook_created', {}, user._id)
    }
    return null
  },
})

/** Schedule, channels, posting mode and story count, from the automation page. */
export const updateConfig = mutation({
  args: {
    id: v.id('automations'),
    cadence: v.optional(cadenceValidator),
    channelIds: v.optional(v.array(v.string())),
    postingMode: v.optional(postingModeValidator),
    maxPostsPerRun: v.optional(v.number()),
    publicationPlan: v.optional(publicationPlanValidator),
    researchMode: v.optional(researchModeValidator),
  },
  returns: v.null(),
  handler: async (ctx, { id, ...changes }) =>
    await updateConfigFor(ctx, await viewerId(ctx), id, changes),
})

export type ConfigChanges = {
  cadence?: Cadence
  channelIds?: string[]
  postingMode?: PostingMode
  maxPostsPerRun?: number
  publicationPlan?: PublicationPlan
  researchMode?: ResearchMode
}

export type PostingMode = 'draft' | 'queue' | 'spread' | 'planned'
export const POSTING_MODES: readonly PostingMode[] = ['draft', 'queue', 'spread', 'planned']

export async function updateConfigFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
  changes: ConfigChanges,
): Promise<null> {
  {
    const automation = await automationOf(ctx, userId, id)
    await validateConfigChanges(ctx, userId, changes, automation)
    const patch: Partial<Doc<'automations'>> = {
      updatedAt: Date.now(),
      configurationRevision: (automation.configurationRevision ?? 0) + 1,
    }
    if (changes.cadence) patch.cadence = normalCadence(changes.cadence)
    if (changes.channelIds) patch.channelIds = changes.channelIds
    if (changes.postingMode) patch.postingMode = changes.postingMode
    if (changes.maxPostsPerRun !== undefined) patch.maxPostsPerRun = changes.maxPostsPerRun
    if (changes.publicationPlan) patch.publicationPlan = normalPlan(changes.publicationPlan)
    if (changes.researchMode) patch.researchMode = changes.researchMode
    await ctx.db.patch(id, patch)
    if (changes.cadence) await scheduleNext(ctx, { ...automation, ...patch })
    return null
  }
}

/** Shared by manual/API edits and reviewed proposals, including validation before any writes. */
export async function validateConfigChanges(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  changes: ConfigChanges,
  current: Pick<
    Doc<'automations'>,
    'cadence' | 'postingMode' | 'maxPostsPerRun' | 'publicationPlan'
  >,
): Promise<void> {
  if (changes.postingMode !== undefined && !POSTING_MODES.includes(changes.postingMode))
    throw new ConvexError('Choose draft, queue, spread or planned posting mode')
  if (changes.researchMode !== undefined && !RESEARCH_MODES.includes(changes.researchMode))
    throw new ConvexError('Choose recent, archive or anniversary research')
  if (changes.publicationPlan) {
    const problem = planProblem(changes.publicationPlan)
    if (problem) throw new ConvexError(problem)
  }
  // The rules depend on the combination, so check the configuration as it would be saved.
  const mode = changes.postingMode ?? current.postingMode
  const stories = changes.maxPostsPerRun ?? current.maxPostsPerRun
  const plan = changes.publicationPlan ?? current.publicationPlan
  const cadence = changes.cadence ?? current.cadence
  if (changes.maxPostsPerRun !== undefined && !Number.isInteger(changes.maxPostsPerRun))
    throw new ConvexError('Give the story count as a whole number')
  if (mode === 'planned') {
    if (!plan) throw new ConvexError('A planned batch needs posting days and a posting time.')
    if (cadence.preset !== 'weekly')
      throw new ConvexError(
        'A planned batch covers seven days, so research must run weekly. Choose a weekly cadence too.',
      )
    const most = Math.min(MAX_PLANNED_STORIES, plan.weekdays.length)
    if (stories < 1 || stories > most)
      throw new ConvexError(
        `A planned batch takes 1 to ${most} ${most === 1 ? 'story' : 'stories'}: one for each posting day.`,
      )
  } else if (stories < 1 || stories > MAX_STORIES_PER_RUN) {
    throw new ConvexError(
      `Between 1 and ${MAX_STORIES_PER_RUN} stories a run. Larger batches need the planned posting mode.`,
    )
  }
  if (changes.channelIds) {
    const channels = await ctx.db
      .query('bufferChannels')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    const known = new Set(
      channels.filter((c) => isTextService(c.service) && c.usable).map((c) => c.channelId),
    )
    if (
      !changes.channelIds.length ||
      new Set(changes.channelIds).size !== changes.channelIds.length ||
      changes.channelIds.some((c) => !known.has(c))
    )
      throw new ConvexError('Pick at least one channel, from your Buffer channels')
  }
  if (changes.cadence) {
    const problem = cadenceProblem(changes.cadence)
    if (problem) throw new ConvexError(problem)
  }
}

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

/** Why a cadence from the API, MCP or app cannot be scheduled, or null when it can. */
/** The cadence as the scheduler reads it: a three-letter lowercase weekday, none for daily. */
export function normalCadence(
  cadence: Doc<'automations'>['cadence'],
): Doc<'automations'>['cadence'] {
  return {
    ...cadence,
    weekday:
      cadence.preset === 'weekly' && cadence.weekday
        ? cadence.weekday.toLowerCase().slice(0, 3)
        : null,
  }
}

export function cadenceProblem(cadence: Doc<'automations'>['cadence']): string | null {
  if (!['daily', 'weekly'].includes(cadence.preset)) return 'Choose a daily or weekly cadence.'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cadence.time))
    return 'Give the time as HH:MM, from 00:00 to 23:59.'
  if (cadence.preset === 'weekly') {
    if (!cadence.weekday || !WEEKDAYS.includes(cadence.weekday.toLowerCase().slice(0, 3)))
      return 'A weekly cadence needs a weekday, such as monday.'
  }
  return null
}

/** Saves how the automation's headline cards look. A logo that is replaced is deleted. */
export const setCardDesign = mutation({
  args: { id: v.id('automations'), design: cardDesignValidator },
  returns: v.null(),
  handler: async (ctx, { id, design }) => {
    const automation = await automationOf(ctx, await viewerId(ctx), id)
    const clean: CardDesign = {
      ...design,
      networks: design.networks?.length ? [...new Set(design.networks)] : undefined,
      themes: design.themes.map((t) => ({
        ...t,
        name: t.name.trim(),
        when: t.when.trim(),
        keywords: [...new Set(t.keywords.map((k) => k.trim()).filter(Boolean))],
        background: t.background.toLowerCase(),
        text: t.text.toLowerCase(),
        accent: t.accent.toLowerCase(),
      })),
    }
    const problem = designProblem(clean)
    if (problem) throw new ConvexError(problem)
    if (clean.logo && clean.logo !== automation.cardDesign?.logo) {
      const meta = await ctx.db.system.get(clean.logo)
      if (!meta) throw new ConvexError('The logo did not upload. Try again.')
      if (!['image/png', 'image/jpeg'].includes(meta.contentType ?? ''))
        throw new ConvexError('Use a PNG or JPEG logo.')
      if (meta.size > 1_000_000) throw new ConvexError('Use a logo under 1 MB.')
    }
    const old = automation.cardDesign?.logo
    if (old && old !== clean.logo) await ctx.storage.delete(old)
    await ctx.db.patch(id, { cardDesign: clean, updatedAt: Date.now() })
    return null
  },
})

/** What a theme suggestion is made from, and whether today's allowance has room for it. */
export const themeSuggestionContext = internalMutation({
  args: { userId: v.id('users'), id: v.id('automations') },
  handler: async (ctx, { userId, id }) => {
    const automation = await automationOf(ctx, userId, id)
    const version = await latestVersion(ctx, id)
    if (!version) throw new ConvexError('The playbook is not ready yet.')
    const { ok } = await take(ctx, `card-themes:${userId}`, 24 * 60 * 60_000, 10)
    if (!ok) throw new ConvexError('That is 10 suggestions today. Try again tomorrow.')
    const user = await ctx.db.get(userId)
    const playbook = version.playbook as Playbook
    return {
      user: user!,
      usesOwnKey: Boolean(user?.anthropicKeyEnc),
      brief: [
        `Account: ${playbook.name}`,
        `About: ${playbook.about}`,
        `Posts about: ${playbook.include.join(' ')}`,
        `Research: ${automation.setup.research}`,
      ].join('\n'),
    }
  },
})

/** Where the app uploads a card logo before saving it with setCardDesign. */
export const cardLogoUploadUrl = mutation({
  args: { id: v.id('automations') },
  returns: v.string(),
  handler: async (ctx, { id }) => {
    await automationOf(ctx, await viewerId(ctx), id)
    return await ctx.storage.generateUploadUrl()
  },
})

export const setStatus = mutation({
  args: { id: v.id('automations'), status: v.union(v.literal('active'), v.literal('paused')) },
  returns: v.null(),
  handler: async (ctx, { id, status }) => await setStatusFor(ctx, await viewerId(ctx), id, status),
})

export async function setStatusFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
  status: 'active' | 'paused',
): Promise<null> {
  {
    const automation = await automationOf(ctx, userId, id)
    if (!automation.playbookVersionId) throw new ConvexError('The playbook is not ready yet')
    const user = await ctx.db.get(automation.userId)
    if (status === 'active' && user && allowanceFor(user).runsLeft === 0)
      throw new ConvexError(outOfRunsMessage(user))
    await ctx.db.patch(id, { status, consecutiveFailures: 0, updatedAt: Date.now() })
    await scheduleNext(ctx, { ...automation, status })
    if (status === 'active' && automation.status !== 'active')
      await funnelEvent(ctx, 'automation_activated', {}, automation.userId)
    return null
  }
}

export const remove = mutation({
  args: { id: v.id('automations') },
  returns: v.null(),
  handler: async (ctx, { id }) => await removeFor(ctx, await viewerId(ctx), id),
})

export async function removeFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
): Promise<null> {
  {
    const automation = await automationOf(ctx, userId, id)
    if (automation.scheduledFnId) await ctx.scheduler.cancel(automation.scheduledFnId)
    await ctx.db.patch(id, {
      status: 'paused',
      deletedAt: Date.now(),
      scheduledFnId: undefined,
      nextRunAt: undefined,
      nextRunSetFor: undefined,
    })
    return null
  }
}

/**
 * The home page in one query: each automation with its last run in words, posts this week, and
 * the drafts waiting for a yes.
 */
export const dashboard = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const weekAgo = Date.now() - 7 * 86_400_000
    const rows = await ctx.db
      .query('automations')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .order('desc')
      .collect()
    // A post the person deleted in Buffer is gone from their feed, so home neither counts nor
    // lists it; the run page still shows what happened to it.
    const recentPosts = (
      await ctx.db
        .query('posts')
        .withIndex('by_user_createdAt', (q) => q.eq('userId', userId).gt('createdAt', weekAgo))
        .collect()
    ).filter((p) => p.status !== 'deleted')
    const channels = await ctx.db
      .query('bufferChannels')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    const names = new Map(channels.map((c) => [c.channelId, c.name]))
    const limits = new Map(
      channels.filter((c) => c.maxLength).map((c) => [c.channelId, c.maxLength!] as const),
    )
    const live = rows.filter((a) => !a.deletedAt)
    // The week's runs for every automation in one read, oldest first. The latest run comes from
    // there, so only an automation that has been quiet all week needs a lookup of its own.
    const weekRuns = await ctx.db
      .query('runs')
      .withIndex('by_user_startedAt', (q) => q.eq('userId', userId).gt('startedAt', weekAgo))
      .collect()
    const runsBy = new Map<Id<'automations'>, Doc<'runs'>[]>()
    for (const r of weekRuns) {
      if (!r.automationId) continue
      const runs = runsBy.get(r.automationId)
      if (runs) runs.push(r)
      else runsBy.set(r.automationId, [r])
    }
    const perAutomation = await Promise.all(
      live.map(async (a) => {
        const runsThisWeek = runsBy.get(a._id) ?? []
        const last =
          runsThisWeek.at(-1) ??
          (await ctx.db
            .query('runs')
            .withIndex('by_automation_startedAt', (q) => q.eq('automationId', a._id))
            .order('desc')
            .first())
        // Where the last run's posts are now, so the row says what came of it rather than its
        // last log line, which goes stale once a post is approved, sent or deleted in Buffer.
        const lastPosts =
          last?.finishedAt && last.status === 'done'
            ? (
                await ctx.db
                  .query('posts')
                  .withIndex('by_run', (q) => q.eq('runId', last._id))
                  .collect()
              ).filter((p) => !p.reviewSkipped)
            : []
        const has = (...statuses: string[]) =>
          lastPosts.filter((p) => statuses.includes(p.status)).length
        const outcome = {
          sent: has('sent'),
          booked: has('queued', 'scheduled', 'publishing'),
          drafts: has('draft'),
          held: has('held'),
          deleted: has('deleted'),
          dry: has('dry'),
        }
        return { a, runsThisWeek, last, outcome }
      }),
    )
    const sentBy = new Map<Id<'automations'>, Doc<'posts'>[]>()
    for (const p of recentPosts) {
      if (!p.bufferPostId) continue
      const sent = sentBy.get(p.automationId)
      if (sent) sent.push(p)
      else sentBy.set(p.automationId, [p])
    }
    const automations = []
    for (const { a, runsThisWeek, last, outcome } of perAutomation) {
      const sent = sentBy.get(a._id) ?? []
      automations.push({
        _id: a._id,
        name: a.name,
        status: a.status,
        cadence: a.cadence,
        timezone: a.timezone,
        nextRunAt: a.nextRunSetFor ?? a.nextRunAt ?? null,
        lastRun: last
          ? {
              _id: last._id,
              startedAt: last.startedAt,
              finished: Boolean(last.finishedAt),
              status: last.status,
              kind: last.kind,
              note: last.steps.at(-1)?.note ?? '',
              posted: last.posted ?? 0,
              kept: last.kept ?? 0,
              found: last.found ?? 0,
              outcome,
            }
          : null,
        postsThisWeek: sent.length,
        /** When each post of the last week reached Buffer, for the activity strip. */
        postTimes: sent.map((p) => p.createdAt),
        /** The week's real runs, so each day of the strip can open its run. */
        weekRuns: runsThisWeek
          .filter((r) => r.kind !== 'dry')
          .map((r) => ({ _id: r._id, at: r.startedAt, status: r.status })),
        /** Whether a run can start from home: there is a playbook and no run going. */
        canRun: Boolean(a.playbookVersionId) && a.status !== 'generating',
        running: Boolean(last && !last.finishedAt && Date.now() - last.startedAt < 15 * 60_000),
      })
    }
    const drafts = recentPosts
      .filter((p) => p.status === 'draft' && p.bufferPostId && !p.reviewSkipped)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((p) => ({
        _id: p._id,
        runId: p.runId,
        automationId: p.automationId,
        channelName: names.get(p.channelId) ?? serviceLabel(p.service),
        channelId: p.channelId,
        bufferPostId: p.bufferPostId ?? null,
        service: p.service,
        text: p.text,
        limit: limits.get(p.channelId) ?? SERVICE_LIMITS[p.service as Service]?.maxLength ?? 280,
        createdAt: p.createdAt,
      }))
    const automationNames = new Map(automations.map((a) => [a._id, a.name]))
    const avatars = new Map(channels.map((c) => [c.channelId, c.avatar ?? null]))
    const toCard = (p: Doc<'posts'>) => ({
      _id: p._id,
      runId: p.runId,
      automationId: p.automationId,
      automationName: automationNames.get(p.automationId) ?? '',
      channelName: names.get(p.channelId) ?? serviceLabel(p.service),
      channelAvatar: avatars.get(p.channelId) ?? null,
      channelId: p.channelId,
      bufferPostId: p.bufferPostId ?? null,
      service: p.service,
      status: p.status,
      text: p.text,
      createdAt: p.createdAt,
      at: p.sentAt ?? p.dueAt ?? p.plannedFor ?? null,
    })
    const inBuffer = recentPosts.filter(
      (p) => p.bufferPostId && p.status !== 'draft' && automationNames.has(p.automationId),
    )
    const now = Date.now()
    /** The next post Buffer will publish, when its time is known, for the "Up next" card. */
    const upcoming: ReturnType<typeof toCard> | null =
      inBuffer
        .filter(
          (p) =>
            (p.status === 'scheduled' || p.status === 'queued') &&
            (p.dueAt ?? p.plannedFor ?? 0) > now,
        )
        .sort((a, b) => (a.dueAt ?? a.plannedFor!) - (b.dueAt ?? b.plannedFor!))
        .map(toCard)[0] ?? null
    /** What went to Buffer lately, newest first, so home shows the posts and not just counts. */
    const recent = inBuffer
      .filter((p) => p._id !== upcoming?._id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 5)
      .map(toCard)
    const user = await ctx.db.get(userId)
    const active = automations.filter((a) => a.status === 'active' && a.nextRunAt)
    return {
      automations,
      drafts,
      // Same posts as Recent posts lists: none from a deleted automation, so the two agree.
      postsThisWeek: recentPosts.filter(
        (p) => p.bufferPostId && automationNames.has(p.automationId),
      ).length,
      nextRunAt: active.length ? Math.min(...active.map((a) => a.nextRunAt!)) : null,
      nextRunName: active.length
        ? active.reduce((a, b) => (b.nextRunAt! < a.nextRunAt! ? b : a)).name
        : null,
      recent,
      upcoming,
      timezone: user?.timezone ?? 'UTC',
    }
  },
})

/** Posts on one automation in the last 30 days, with Buffer's metrics summed, for its page. */
export const performance = query({
  args: { id: v.id('automations') },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const a = await ctx.db.get(id)
    if (!a || a.userId !== userId) return null
    const since = Date.now() - 30 * 86_400_000
    const posts = (
      await ctx.db
        .query('posts')
        .withIndex('by_user_createdAt', (q) => q.eq('userId', userId).gt('createdAt', since))
        .collect()
    ).filter((p) => p.automationId === id && p.bufferPostId && p.status !== 'deleted')
    const sent = posts.filter((p) => p.status === 'sent')
    const totals = new Map<string, number>()
    let best: { title: string; value: number; type: string; runId: Id<'runs'> } | null = null
    for (const p of sent) {
      for (const m of p.metrics ?? []) {
        totals.set(m.type, (totals.get(m.type) ?? 0) + m.value)
        if (m.type === 'impressions' || m.type === 'views') {
          if (!best || m.value > best.value) {
            const story = await ctx.db.get(p.storyId)
            best = { title: story?.title ?? '', value: m.value, type: m.type, runId: p.runId }
          }
        }
      }
    }
    return {
      posts: posts.length,
      sent: sent.length,
      drafts: posts.filter((p) => p.status === 'draft').length,
      withMetrics: sent.filter((p) => p.metrics?.length).length,
      totals: [...totals]
        .map(([type, value]) => ({ type, value }))
        .sort((x, y) => y.value - x.value),
      best,
    }
  },
})

/** Adds a skip rule to the playbook as a new version, from a story the person did not want. */
export const addExcludeRule = mutation({
  args: { id: v.id('automations'), rule: v.string() },
  returns: v.number(),
  handler: async (ctx, { id, rule }) => await addExcludeRuleFor(ctx, await viewerId(ctx), id, rule),
})

export async function addExcludeRuleFor(
  ctx: MutationCtx,
  userId: Id<'users'>,
  id: Id<'automations'>,
  rule: string,
): Promise<number> {
  {
    const automation = await automationOf(ctx, userId, id)
    const text = rule.trim().replace(/\s+/g, ' ')
    if (text.length < 3 || text.length > 200) throw new ConvexError('A rule is one short sentence.')
    const latest = await latestVersion(ctx, id)
    if (!latest) throw new ConvexError('The playbook is not ready yet')
    const playbook = Playbook.parse(latest.playbook)
    const sentence = /[.!?]$/.test(text) ? text : `${text}.`
    if (playbook.exclude.some((e) => e.toLowerCase() === sentence.toLowerCase()))
      return latest.version
    const next = { ...playbook, exclude: [...playbook.exclude, sentence] }
    const version = latest.version + 1
    const versionId = await ctx.db.insert('playbookVersions', {
      automationId: id,
      version,
      playbook: next,
      text: renderPlaybook(next),
      createdBy: 'user',
      createdAt: Date.now(),
    })
    await ctx.db.patch(id, {
      playbookVersionId: versionId,
      configurationRevision: (automation.configurationRevision ?? 0) + 1,
      updatedAt: Date.now(),
    })
    return version
  }
}

/** Runs this many in a row that could not open a source before the app suggests removing it. */
export const SOURCE_FAILURES_TO_FLAG = 2

/** After research: counts a failure for each source that would not open, and clears any that did. */
export const noteSourceHealth = internalMutation({
  args: { automationId: v.id('automations'), failed: v.array(v.string()), ok: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { automationId, failed, ok }) => {
    const automation = await ctx.db.get(automationId)
    if (!automation || (!failed.length && !automation.sourceIssues?.length)) return null
    const now = Date.now()
    const issues = (automation.sourceIssues ?? []).filter((i) => !ok.includes(i.host))
    for (const host of failed) {
      const known = issues.find((i) => i.host === host)
      if (known) {
        known.failures++
        known.lastAt = now
      } else issues.push({ host, failures: 1, lastAt: now })
    }
    await ctx.db.patch(automationId, { sourceIssues: issues })
    return null
  },
})

/** Takes every source on this host out of the playbook, as a new version. */
export const removeSource = mutation({
  args: { id: v.id('automations'), host: v.string() },
  returns: v.number(),
  handler: async (ctx, { id, host }) => {
    const automation = await automationOf(ctx, await viewerId(ctx), id)
    const latest = await latestVersion(ctx, id)
    if (!latest) throw new ConvexError('The playbook is not ready yet')
    const playbook = Playbook.parse(latest.playbook)
    const sources = playbook.sources.filter((s) => {
      try {
        return !s.url || new URL(s.url).hostname.replace(/^www\./, '') !== host
      } catch {
        return true
      }
    })
    const issues = (automation.sourceIssues ?? []).filter((i) => i.host !== host)
    if (sources.length === playbook.sources.length) {
      await ctx.db.patch(id, { sourceIssues: issues })
      return latest.version
    }
    const next = { ...playbook, sources }
    const version = latest.version + 1
    const versionId = await ctx.db.insert('playbookVersions', {
      automationId: id,
      version,
      playbook: next,
      text: renderPlaybook(next),
      createdBy: 'user',
      createdAt: Date.now(),
    })
    await ctx.db.patch(id, {
      playbookVersionId: versionId,
      sourceIssues: issues,
      configurationRevision: (automation.configurationRevision ?? 0) + 1,
      updatedAt: Date.now(),
    })
    return version
  },
})

/** Keeps a source that keeps failing, and stops flagging it. */
export const keepSource = mutation({
  args: { id: v.id('automations'), host: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, host }) => {
    const automation = await automationOf(ctx, await viewerId(ctx), id)
    await ctx.db.patch(id, {
      sourceIssues: (automation.sourceIssues ?? []).map((i) =>
        i.host === host ? { ...i, dismissed: true } : i,
      ),
    })
    return null
  },
})
