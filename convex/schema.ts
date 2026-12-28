import { authTables } from '@convex-dev/auth/server'
import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { cardContentValidator, cardDesignValidator } from './lib/cardDesign'

export const usageValidator = v.object({
  inputTokens: v.number(),
  outputTokens: v.number(),
  cacheWriteTokens: v.number(),
  cacheReadTokens: v.number(),
  webSearches: v.number(),
  webFetches: v.number(),
})

export const aiCallRecordValidator = v.object({
  model: v.string(),
  stopReason: v.union(v.string(), v.null()),
  usage: usageValidator,
  costUsd: v.number(),
  durationMs: v.number(),
  refusal: v.union(v.string(), v.null()),
})

export const cadenceValidator = v.object({
  preset: v.union(v.literal('daily'), v.literal('weekly')),
  time: v.string(),
  weekday: v.union(v.string(), v.null()),
})

/** One story per chosen local day at one local time (lib/plan). */
export const publicationPlanValidator = v.object({
  time: v.string(),
  weekdays: v.array(v.string()),
})

/** lib/ai/research ResearchMode: recent news, history, or on this day. */
export const researchModeValidator = v.union(
  v.literal('recent'),
  v.literal('archive'),
  v.literal('anniversary'),
)

export const postingModeValidator = v.union(
  v.literal('draft'),
  v.literal('queue'),
  v.literal('spread'),
  v.literal('planned'),
)

export const automationConfigChangesValidator = v.object({
  cadence: v.optional(cadenceValidator),
  channelIds: v.optional(v.array(v.string())),
  postingMode: v.optional(postingModeValidator),
  maxPostsPerRun: v.optional(v.number()),
  publicationPlan: v.optional(publicationPlanValidator),
  researchMode: v.optional(researchModeValidator),
})

export const automationEditSnapshotValidator = v.object({
  cadence: cadenceValidator,
  channelIds: v.array(v.string()),
  postingMode: postingModeValidator,
  maxPostsPerRun: v.number(),
  publicationPlan: v.optional(publicationPlanValidator),
  researchMode: v.optional(researchModeValidator),
  text: v.string(),
  timezone: v.string(),
})

/** The seven setup answers (lib/ai/setup), as the automation keeps them. */
export const setupValidator = v.object({
  research: v.string(),
  services: v.array(v.string()),
  avoid: v.string(),
  sources: v.array(v.string()),
  onlyTheseSources: v.boolean(),
  cadence: cadenceValidator,
  maxStories: v.number(),
  postingMode: v.union(v.literal('draft'), v.literal('queue')),
})

/** A story a caller asks a run to cover, from the API, an inbound hook or MCP. */
export const hintValidator = v.object({
  title: v.string(),
  url: v.optional(v.string()),
  notes: v.optional(v.string()),
})

export default defineSchema({
  ...authTables,
  /** Convex Auth's users table, plus the settings the app keeps for each person. */
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    /** Conceal the email in the persistent sidebar during screen sharing. */
    hideSidebarEmail: v.optional(v.boolean()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    /** IANA time zone, such as Africa/Johannesburg. Runs are scheduled in it. */
    timezone: v.optional(v.string()),
    /** Runs and dry runs used on the free allowance (lib/limits). */
    freeRunsUsed: v.optional(v.number()),
    freeDryRunsUsed: v.optional(v.number()),
    /** Runs given back because they produced no posts, counted so there is an end to them. */
    emptyRunsGivenBack: v.optional(v.number()),
    /** Playbooks written on Dispatchlet's key today (UTC day), capped so a loop cannot burn the key. */
    generationDay: v.optional(v.string()),
    generationsToday: v.optional(v.number()),
    /** The person's own Anthropic key, AES-GCM encrypted, which lifts the run allowance. */
    anthropicKeyEnc: v.optional(v.string()),
    anthropicKeyInvalidAt: v.optional(v.number()),
    /** When to be told after a run: every, drafts (only when drafts wait), problems, never. */
    emailPrefs: v.optional(v.string()),
    /** Whether that goes by email. Push goes to every device with a subscription. */
    emailEnabled: v.optional(v.boolean()),
    /** Set once, so the first-run milestones are only said once. */
    firstPlaybookAt: v.optional(v.number()),
    firstPostAt: v.optional(v.number()),
    /** Chat uses its own daily attempt allowance, never scheduled-run or dry-run credits. */
    chatDay: v.optional(v.string()),
    chatTurnsToday: v.optional(v.number()),
    chatLastTurnAt: v.optional(v.number()),
    chatActiveTurnId: v.optional(v.id('automationChatTurns')),
    /** The paid plan, from Paddle's subscription webhooks (billing.ts). */
    paddleCustomerId: v.optional(v.string()),
    plan: v.optional(
      v.object({
        subscriptionId: v.string(),
        /** Paddle's status: active, trialing, past_due, paused or canceled. */
        status: v.string(),
        interval: v.union(v.literal('month'), v.literal('year')),
        periodStart: v.number(),
        periodEnd: v.number(),
        /** Set when the person has cancelled: the plan lasts until then. */
        cancelAt: v.optional(v.number()),
        /** Paddle's occurred_at of the event this came from, so an older event cannot undo it. */
        eventAt: v.number(),
      }),
    ),
    /** Runs and dry runs used on the plan in the allowance month starting at planWindowStart. */
    planRunsUsed: v.optional(v.number()),
    planDryRunsUsed: v.optional(v.number()),
    planWindowStart: v.optional(v.number()),
    /**
     * Runs given as thanks (feedback that shipped), spent only once the free or plan runs for the
     * month are gone. Never resets.
     */
    bonusRuns: v.optional(v.number()),
    /** When the person last opened the feedback form, so replies since then show as new. */
    feedbackSeenAt: v.optional(v.number()),
    /** Set when the person answers or dismisses the one-time "how did it go" ask on home. */
    feedbackAskedAt: v.optional(v.number()),
    /** The code in the person's invite link (dispatchlet.com/?ref=…), made on first look. */
    referralCode: v.optional(v.string()),
    /** Headline cards on real posts until then, from free months earned by inviting friends. */
    cardsUntil: v.optional(v.number()),
    /** Set while a referral month moves this person's renewal on in Paddle (one at a time). */
    referralRewardingAt: v.optional(v.number()),
    /**
     * Occasional product-update emails, as the person chose. Unset: on for accounts made from
     * PRODUCT_UPDATES_FROM (productUpdates.ts), off for older ones, which must opt in.
     */
    productUpdates: v.optional(v.boolean()),
    /** The secret in the unsubscribe link of product-update emails, made on first send. */
    unsubscribeToken: v.optional(v.string()),
  })
    .index('email', ['email'])
    .index('phone', ['phone'])
    .index('by_paddleCustomerId', ['paddleCustomerId'])
    .index('by_referralCode', ['referralCode'])
    .index('by_unsubscribeToken', ['unsubscribeToken']),
  /**
   * One Buffer grant per user, from sign-in. Tokens are AES-GCM encrypted (lib/crypto). Buffer's
   * refresh tokens are single-use, so `refreshingAt` is a lock: only one refresh may run at once.
   */
  bufferConnections: defineTable({
    userId: v.id('users'),
    bufferAccountId: v.string(),
    accessTokenEnc: v.string(),
    refreshTokenEnc: v.optional(v.string()),
    expiresAt: v.number(),
    scope: v.string(),
    refreshingAt: v.optional(v.number()),
    needsReauth: v.optional(v.boolean()),
    lastRefreshedAt: v.optional(v.number()),
    /** Buffer's rate-limit headers from the latest call, for the two-account budget check. */
    lastRateLimit: v.optional(v.string()),
    lastRateLimitAt: v.optional(v.number()),
    /** Buffer's `pk` for this grant's budget: the same for two accounts if the budget is shared. */
    ratePartition: v.optional(v.string()),
    /** Networks in the Buffer account that Dispatchlet cannot post to, such as instagram. */
    otherServices: v.optional(v.array(v.string())),
    /** The "Dispatchlet" tag id in each Buffer organization, created on first publish. */
    tags: v.optional(
      v.array(
        v.object({ organizationId: v.string(), tagId: v.string(), name: v.optional(v.string()) }),
      ),
    ),
    updatedAt: v.number(),
  }).index('by_user', ['userId']),
  /** The text channels in the user's Buffer organizations, refreshed by channel sync. */
  bufferChannels: defineTable({
    userId: v.id('users'),
    organizationId: v.string(),
    channelId: v.string(),
    service: v.string(),
    name: v.string(),
    displayName: v.optional(v.string()),
    avatar: v.optional(v.string()),
    usable: v.boolean(),
    /** Why it is not usable, from Buffer: disconnected or locked (over the plan's channel limit). */
    problem: v.optional(v.string()),
    /** The channel's own post limit when Buffer reports one (Premium X, a Mastodon server). */
    maxLength: v.optional(v.number()),
    syncedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_channel', ['userId', 'channelId']),
  /** The latest known Buffer call budget per partition, spent as calls are reserved (lib/budget). */
  bufferBudgets: defineTable({
    partition: v.string(),
    windows: v.array(
      v.object({ name: v.string(), limit: v.number(), remaining: v.number(), resetAt: v.number() }),
    ),
    observedAt: v.number(),
  }).index('by_partition', ['partition']),
  /** When an alert email went out, so the unauthenticated alert endpoint can rate-limit itself. */
  alertsSent: defineTable({ kind: v.string(), sentAt: v.number() }).index('by_kind_sentAt', [
    'kind',
    'sentAt',
  ]),
  /** When each recurring job last completed, so alerts.health can tell when one has stopped. */
  heartbeats: defineTable({ kind: v.string(), at: v.number() }).index('by_kind', ['kind']),
  /** An automation: the setup answers that are configuration, plus its schedule state. */
  automations: defineTable({
    userId: v.id('users'),
    name: v.string(),
    /** generating (playbook on its way), ready (never enabled), active, paused, failed (needs a look). */
    status: v.string(),
    setup: setupValidator,
    channelIds: v.array(v.string()),
    cadence: cadenceValidator,
    timezone: v.string(),
    postingMode: v.string(),
    maxPostsPerRun: v.number(),
    /** Required when postingMode is 'planned'; kept when switching away so it can come back. */
    publicationPlan: v.optional(publicationPlanValidator),
    /** Absent means recent news, the behaviour before research modes existed. */
    researchMode: v.optional(researchModeValidator),
    /** How its headline cards look, for networks that need an image. Absent means the default. */
    cardDesign: v.optional(cardDesignValidator),
    playbookVersionId: v.optional(v.id('playbookVersions')),
    /** Optimistic concurrency for editorial/configuration edits; absent means revision zero. */
    configurationRevision: v.optional(v.number()),
    /** Why generation failed, shown on the setup screen. */
    generationError: v.optional(v.string()),
    /** When the next run really starts, after spreading a busy minute (automations.spreadStart). */
    nextRunAt: v.optional(v.number()),
    /** The time the person set for it, which is what the app shows. */
    nextRunSetFor: v.optional(v.number()),
    scheduledFnId: v.optional(v.id('_scheduled_functions')),
    lastRunAt: v.optional(v.number()),
    consecutiveFailures: v.optional(v.number()),
    /** Playbook sources whose page would not open, run after run, until one opens or is removed. */
    sourceIssues: v.optional(
      v.array(
        v.object({
          host: v.string(),
          failures: v.number(),
          lastAt: v.number(),
          /** The person chose to keep it; not flagged again. */
          dismissed: v.optional(v.boolean()),
        }),
      ),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_nextRunAt', ['nextRunAt']),
  /** Every saved playbook, newest version highest. A run keeps the version it started with. */
  playbookVersions: defineTable({
    automationId: v.id('automations'),
    version: v.number(),
    playbook: v.any(),
    text: v.string(),
    createdBy: v.string(),
    createdAt: v.number(),
  }).index('by_automation_version', ['automationId', 'version']),
  /** Reviewed configuration proposals and their immutable before/after revision snapshots. */
  automationEdits: defineTable({
    automationId: v.id('automations'),
    baseRevision: v.number(),
    before: automationEditSnapshotValidator,
    after: automationEditSnapshotValidator,
    summary: v.array(v.string()),
    status: v.union(v.literal('proposed'), v.literal('applied'), v.literal('discarded')),
    restoresEditId: v.optional(v.id('automationEdits')),
    createdAt: v.number(),
    appliedAt: v.optional(v.number()),
    appliedRevision: v.optional(v.number()),
  }).index('by_automation', ['automationId']),
  /** One bounded, private editing conversation per automation. */
  automationConversations: defineTable({
    automationId: v.id('automations'),
    turnCount: v.number(),
    createdAt: v.number(),
  }).index('by_automation', ['automationId']),
  automationChatTurns: defineTable({
    conversationId: v.id('automationConversations'),
    requestId: v.string(),
    userId: v.id('users'),
    userText: v.string(),
    baseRevision: v.number(),
    /** Bounded context captured before the model call; never returned in public chat queries. */
    prompt: v.string(),
    status: v.union(v.literal('pending'), v.literal('complete'), v.literal('failed')),
    kind: v.optional(
      v.union(
        v.literal('proposal'),
        v.literal('clarification'),
        v.literal('unsupported'),
        v.literal('answer'),
      ),
    ),
    assistantText: v.optional(v.string()),
    featureRequest: v.optional(v.string()),
    alternative: v.optional(v.string()),
    proposalId: v.optional(v.id('automationEdits')),
    errorCode: v.optional(
      v.union(
        v.literal('service'),
        v.literal('invalid_response'),
        v.literal('conflict'),
        v.literal('expired'),
        v.literal('declined'),
      ),
    ),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    createdAt: v.number(),
    workerFnId: v.optional(v.id('_scheduled_functions')),
    expiryFnId: v.optional(v.id('_scheduled_functions')),
    budgetId: v.optional(v.id('automationChatBudgets')),
    budgetSettledUsd: v.optional(v.number()),
    callRecorded: v.optional(v.boolean()),
  })
    .index('by_conversation', ['conversationId'])
    .index('by_conversation_request', ['conversationId', 'requestId']),
  /** Shared-key chat reservations and reconciled spend, independent of run credits. */
  automationChatBudgets: defineTable({
    day: v.string(),
    reservedUsd: v.number(),
    chargedUsd: v.number(),
  }).index('by_day', ['day']),
  /**
   * "Give a month, get a month": one row per friend who joined through someone's invite link.
   * The friend's first month is free (a Paddle discount at checkout); the referrer earns a month
   * once the friend has paid for one: a renewal on a monthly plan, or a yearly plan still on a
   * month in. A yearly friend earns two.
   */
  referrals: defineTable({
    referrerId: v.id('users'),
    friendId: v.id('users'),
    status: v.union(
      /** Joined through the link; no plan yet. */
      v.literal('joined'),
      /** On the plan, in the free month; checked again a month on. */
      v.literal('subscribed'),
      /** Paid for a month: the referrer's months are given (or queued for the owner). */
      v.literal('earned'),
      /** The plan ended before it was paid for, or the monthly cap was reached. */
      v.literal('lapsed'),
    ),
    interval: v.optional(v.union(v.literal('month'), v.literal('year'))),
    subscribedAt: v.optional(v.number()),
    /** Times the paid month was checked for and not found yet (a late renewal). */
    checks: v.optional(v.number()),
    months: v.optional(v.number()),
    earnedAt: v.optional(v.number()),
    /** How the months were given: the paid subscription moved on, or the plan's runs and cards. */
    reward: v.optional(v.union(v.literal('subscription'), v.literal('runs'), v.literal('owner'))),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_friend', ['friendId'])
    .index('by_referrer', ['referrerId', 'createdAt']),
  /**
   * Product feedback, sent only when the person submits it. Context is a consented reference
   * (and a label snapshot for triage), never a copy of conversations, secrets or post text.
   */
  feedback: defineTable({
    userId: v.id('users'),
    requestId: v.string(),
    category: v.union(v.literal('bug'), v.literal('idea'), v.literal('general')),
    message: v.string(),
    source: v.union(v.literal('app'), v.literal('assistant')),
    automationId: v.optional(v.id('automations')),
    automationName: v.optional(v.string()),
    runId: v.optional(v.id('runs')),
    chatTurnId: v.optional(v.id('automationChatTurns')),
    status: v.union(
      v.literal('new'),
      v.literal('reviewing'),
      v.literal('planned'),
      v.literal('done'),
      v.literal('declined'),
    ),
    /** The owner's private triage note. Never shown to the person. */
    note: v.optional(v.string()),
    /** The owner's answer, shown to the person in the app and sent by email. */
    reply: v.optional(v.string()),
    /** Runs given as thanks for this feedback, added to the person's bonus runs once. */
    giftRuns: v.optional(v.number()),
    /** When the owner last answered, so the person sees it as new. */
    answeredAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_user', ['userId', 'createdAt'])
    .index('by_user_request', ['userId', 'requestId'])
    .index('by_status', ['status', 'createdAt']),
  /**
   * One row per run of an automation (scheduled, run now, dry run) and per eval run. Totals are
   * summed from aiCalls as each step finishes, so the live run log and the cost per run come from
   * one place.
   */
  runs: defineTable({
    userId: v.optional(v.id('users')),
    automationId: v.optional(v.id('automations')),
    playbookVersionId: v.optional(v.id('playbookVersions')),
    /** scheduled, now, dry, or eval (a fixture run from the CLI). */
    kind: v.string(),
    fixtureId: v.optional(v.number()),
    /** researching, writing, publishing, done, failed, skipped. */
    status: v.string(),
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
    /** When sendHeld is next booked for this run's held posts, so the sweeper does not book another. */
    heldRetryAt: v.optional(v.number()),
    /** The step log, newest last. */
    steps: v.array(v.object({ step: v.string(), at: v.number(), note: v.string() })),
    /** Pages research opened or tried to, so later runs do not repeat them (lib/sourceHistory). */
    opened: v.optional(v.array(v.object({ url: v.string(), failed: v.boolean() }))),
    usage: usageValidator,
    costUsd: v.number(),
    /** Counts for the list views. */
    found: v.optional(v.number()),
    kept: v.optional(v.number()),
    posted: v.optional(v.number()),
    /** A dry run's posts that passed every check: what it would have sent. */
    wouldSend: v.optional(v.number()),
    /** What research found, kept on eval runs. */
    result: v.optional(v.any()),
    error: v.optional(v.string()),
    /** Set when the person shares the run; anyone with the link can read it. */
    shareToken: v.optional(v.string()),
    /** Where the run was started from: schedule, app, api, hook or mcp. */
    startedBy: v.optional(v.string()),
    /** A story the caller asked this run to cover (API, inbound hook, MCP). */
    hint: v.optional(hintValidator),
    /** Charged to the free allowance, so a failure on Dispatchlet's side can give it back. */
    freeRun: v.optional(v.boolean()),
    /** With freeRun: the run came out of the paid plan's monthly runs, not the free ones. */
    planRun: v.optional(v.boolean()),
    /** With freeRun: the run came out of the bonus runs, once the month's runs were gone. */
    bonusRun: v.optional(v.boolean()),
  })
    .index('by_user', ['userId'])
    /** Every automation's run has its user (runs.start), so home reads the week in one query. */
    .index('by_user_startedAt', ['userId', 'startedAt'])
    .index('by_automation_startedAt', ['automationId', 'startedAt'])
    .index('by_kind_startedAt', ['kind', 'startedAt'])
    .index('by_finishedAt_startedAt', ['finishedAt', 'startedAt'])
    .index('by_shareToken', ['shareToken']),
  /** Every story a run considered, with the decision, so the next run never repeats one. */
  stories: defineTable({
    automationId: v.id('automations'),
    runId: v.id('runs'),
    title: v.string(),
    canonicalUrl: v.string(),
    source: v.string(),
    publishedAt: v.string(),
    summary: v.string(),
    whyItMatters: v.string(),
    keyFacts: v.array(v.string()),
    confidence: v.number(),
    /** Historical research: when the event happened, and the posting date an anniversary is for. */
    eventDate: v.optional(v.string()),
    forDate: v.optional(v.string()),
    /** kept, skipped_dup, skipped_quality, skipped_limit, dry (kept on a dry run, not covered). */
    decision: v.string(),
    reason: v.string(),
    review: v.optional(
      v.object({
        reason: v.string(),
        at: v.number(),
        appliedRule: v.optional(v.string()),
        appliedVersion: v.optional(v.number()),
      }),
    ),
    dupOf: v.optional(v.id('stories')),
    /**
     * Kept, but none of its posts reached Buffer (all rejected, skipped or refused) when its run
     * finished. Such a story is not counted as covered, so a later run may try it again.
     */
    notPosted: v.optional(v.boolean()),
    /** Buffer's idea id once the person saved this story to their Ideas board. */
    ideaId: v.optional(v.string()),
    /** Set while a save to Buffer Ideas is in flight, so a second click cannot save twice. */
    ideaSavingAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_run', ['runId'])
    .index('by_automation_decision', ['automationId', 'decision'])
    .index('by_automation_url', ['automationId', 'canonicalUrl']),
  /** Every post written, and what Buffer did with it. */
  posts: defineTable({
    userId: v.id('users'),
    automationId: v.id('automations'),
    runId: v.id('runs'),
    storyId: v.id('stories'),
    channelId: v.string(),
    service: v.string(),
    text: v.string(),
    thread: v.optional(v.array(v.string())),
    linkAttachment: v.optional(
      v.object({ url: v.string(), title: v.string(), description: v.string() }),
    ),
    /** dry (never sent), rejected (failed a check), draft, queued, scheduled, sent, failed. */
    status: v.string(),
    reason: v.optional(v.string()),
    /** What the headline card says, on networks that need an image (Instagram). */
    card: v.optional(cardContentValidator),
    /** Buffer's help article for a failed post's error, when it has one. */
    errorUrl: v.optional(v.string()),
    bufferPostId: v.optional(v.string()),
    reviewSkipped: v.optional(v.boolean()),
    bufferStatus: v.optional(v.string()),
    externalLink: v.optional(v.string()),
    dueAt: v.optional(v.number()),
    /** A planned batch's publication slot for this post's story, kept while it waits or is held. */
    plannedFor: v.optional(v.number()),
    sentAt: v.optional(v.number()),
    /** The nonce behind the draft's approve link (lib/crypto approveLinkToken), not the link itself. */
    approveToken: v.optional(v.string()),
    /** Buffer's metrics for a sent post, fetched daily from a day after it went out. */
    metrics: v.optional(
      v.array(v.object({ type: v.string(), value: v.number(), unit: v.string() })),
    ),
    metricsUpdatedAt: v.optional(v.number()),
    /** Set while an approval is in flight, so a second click cannot approve twice. */
    approvingAt: v.optional(v.number()),
    /** When the status poll last asked Buffer about this post (status.dueForCheck). */
    statusCheckedAt: v.optional(v.number()),
    /** When the row went to `publishing`, so the sweeper knows a stuck send from a fresh one. */
    publishingAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_run', ['runId'])
    .index('by_user_createdAt', ['userId', 'createdAt'])
    .index('by_createdAt', ['createdAt'])
    .index('by_bufferPostId', ['bufferPostId'])
    .index('by_status_createdAt', ['status', 'createdAt'])
    .index('by_automation_plannedFor', ['automationId', 'plannedFor'])
    /** A run's own automation's recent posts, without reading the rest of the user's. */
    .index('by_automation_createdAt', ['automationId', 'createdAt']),
  /** Every model call, with what it cost, so the cost per run is measured and not guessed. */
  /** AI spend by the hour it happened, so the daily cap reads 24 rows rather than every call. */
  aiSpend: defineTable({
    hourStart: v.number(),
    /** One row per person an hour, so concurrent runs do not all write the same row. */
    userId: v.optional(v.id('users')),
    usd: v.number(),
  })
    .index('by_hour', ['hourStart'])
    .index('by_hour_user', ['hourStart', 'userId'])
    .index('by_user', ['userId']),
  aiCalls: defineTable({
    runId: v.optional(v.id('runs')),
    userId: v.optional(v.id('users')),
    purpose: v.string(),
    model: v.string(),
    stopReason: v.union(v.string(), v.null()),
    usage: usageValidator,
    costUsd: v.number(),
    durationMs: v.number(),
    refusal: v.union(v.string(), v.null()),
    createdAt: v.number(),
  })
    .index('by_run', ['runId'])
    .index('by_user', ['userId'])
    .index('by_createdAt', ['createdAt']),
  /** One row per device that asked for push, as the browser's PushSubscription. */
  pushSubscriptions: defineTable({
    userId: v.id('users'),
    endpoint: v.string(),
    keys: v.object({ p256dh: v.string(), auth: v.string() }),
    userAgent: v.optional(v.string()),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
  })
    .index('by_user', ['userId'])
    .index('by_endpoint', ['endpoint']),
  /**
   * Personal API tokens (SPEC §44.2). Only the SHA-256 hash is stored; the prefix is shown in
   * settings. `source` says whether the person made it or an OAuth consent did.
   */
  apiTokens: defineTable({
    userId: v.id('users'),
    name: v.string(),
    scope: v.union(v.literal('read'), v.literal('write')),
    hash: v.string(),
    prefix: v.string(),
    source: v.string(),
    oauthClientName: v.optional(v.string()),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
  })
    .index('by_hash', ['hash'])
    .index('by_user', ['userId']),
  /** Fixed-window request counts for the API: one row per token-minute and per user-hour. */
  apiRateWindows: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  }).index('by_key', ['key']),
  /** An outbound webhook (SPEC §44.4). The signing secret is AES-GCM encrypted. */
  webhooks: defineTable({
    userId: v.id('users'),
    url: v.string(),
    secretEnc: v.string(),
    events: v.array(v.string()),
    automationId: v.optional(v.id('automations')),
    active: v.boolean(),
    createdAt: v.number(),
    lastDeliveryAt: v.optional(v.number()),
    lastStatus: v.optional(v.string()),
    failedInARow: v.number(),
  }).index('by_user', ['userId']),
  /** One row per attempt series: the payload, the latest attempt and what the receiver said. */
  webhookDeliveries: defineTable({
    webhookId: v.id('webhooks'),
    userId: v.id('users'),
    event: v.string(),
    payload: v.string(),
    attempt: v.number(),
    /** pending, ok, failed. */
    status: v.string(),
    responseStatus: v.optional(v.number()),
    error: v.optional(v.string()),
    nextAttemptAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_webhook_createdAt', ['webhookId', 'createdAt'])
    .index('by_user', ['userId'])
    .index('by_createdAt', ['createdAt']),
  /** Inbound hook URLs (SPEC §44.5): a token in the URL starts a run on one automation. */
  inboundHooks: defineTable({
    userId: v.id('users'),
    automationId: v.id('automations'),
    name: v.string(),
    hash: v.string(),
    prefix: v.string(),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
    uses: v.number(),
  })
    .index('by_hash', ['hash'])
    .index('by_user', ['userId'])
    .index('by_automation', ['automationId']),
})
