/**
 * What an account may run on Dispatchlet's key: the free allowance, or the paid plan's runs each
 * month. An account with its own Anthropic key has no limit.
 */

const num = (name: string, fallback: number) => {
  const raw = Number(process.env[name])
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback
}

export type Allowance = {
  ownKey: boolean
  /** On the paid plan: runs come from its monthly allowance. */
  plan: boolean
  runsLeft: number | null
  dryRunsLeft: number | null
  /** What runsLeft counts down from: the free runs, or the plan's runs this month. */
  runsAllowed: number
}

type AllowanceUser = {
  anthropicKeyEnc?: string
  freeRunsUsed?: number
  freeDryRunsUsed?: number
  plan?: { status: string; periodStart: number; periodEnd: number }
  planRunsUsed?: number
  planDryRunsUsed?: number
  planWindowStart?: number
  bonusRuns?: number
  cardsUntil?: number
}

/** Runs given as thanks, spent after the free or plan runs; they count toward runsLeft. */
export function bonusRunsOf(user: AllowanceUser): number {
  return Math.max(0, Math.floor(user.bonusRuns ?? 0))
}

const DAY_MS = 86_400_000

/** Paddle statuses that keep the plan's runs: a failed renewal keeps them while Paddle retries. */
const LIVE_STATUSES = new Set(['active', 'trialing', 'past_due'])

export function hasLivePlan(user: AllowanceUser, now = Date.now()): boolean {
  if (!user.plan || !LIVE_STATUSES.has(user.plan.status)) return false
  // A failed renewal stays live while Paddle retries; it sends canceled if the retries fail.
  if (user.plan.status === 'past_due') return true
  return now < user.plan.periodEnd + DAY_MS
}

/**
 * Whether real posts may carry headline cards (Instagram): the paid plan, or an address listed in
 * CARDS_FOR_EMAILS (comma-separated) for accounts given them without a subscription. Designing,
 * previews and dry runs are free either way.
 */
export function cardsAllowed(
  user: AllowanceUser & { email?: string | null },
  now = Date.now(),
): boolean {
  if (hasLivePlan(user, now)) return true
  if ((user.cardsUntil ?? 0) > now) return true
  const email = user.email?.trim().toLowerCase()
  if (!email) return false
  return (process.env.CARDS_FOR_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .includes(email)
}

/**
 * The start of the allowance month that contains `now`: the billing period's start, moved on a
 * month at a time. A yearly plan still gets its runs a month at a time.
 */
export function planWindowStart(periodStart: number, now = Date.now()): number {
  let start = periodStart
  for (let months = 1; months <= 36; months++) {
    const next = addMonths(periodStart, months)
    if (next > now) break
    start = next
  }
  return start
}

/** A month on, at the same time of day; the 31st of January becomes the 28th or 29th of February. */
export function addMonths(at: number, months: number): number {
  const date = new Date(at)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, last))
  return date.getTime()
}

/** Runs and dry runs used on the plan this allowance month: none once a new month starts. */
export function planUsage(user: AllowanceUser, now = Date.now()) {
  const window = user.plan ? planWindowStart(user.plan.periodStart, now) : 0
  const current = user.planWindowStart === window
  return {
    window,
    runsUsed: current ? (user.planRunsUsed ?? 0) : 0,
    dryRunsUsed: current ? (user.planDryRunsUsed ?? 0) : 0,
  }
}

export function allowanceFor(user: AllowanceUser, now = Date.now()): Allowance {
  if (user.anthropicKeyEnc)
    return {
      ownKey: true,
      plan: hasLivePlan(user, now),
      runsLeft: null,
      dryRunsLeft: null,
      runsAllowed: 0,
    }
  const bonus = bonusRunsOf(user)
  if (hasLivePlan(user, now)) {
    const used = planUsage(user, now)
    return {
      ownKey: false,
      plan: true,
      runsLeft: Math.max(0, planRunsPerMonth() - used.runsUsed) + bonus,
      dryRunsLeft: Math.max(0, planDryRunsPerMonth() - used.dryRunsUsed),
      runsAllowed: planRunsPerMonth() + bonus,
    }
  }
  return {
    ownKey: false,
    plan: false,
    runsLeft: Math.max(0, freeRunsPerUser() - (user.freeRunsUsed ?? 0)) + bonus,
    dryRunsLeft: Math.max(0, num('FREE_DRY_RUNS_PER_USER', 3) - (user.freeDryRunsUsed ?? 0)),
    runsAllowed: freeRunsPerUser() + bonus,
  }
}

/** When the plan's runs come back: the next allowance month, or the renewal if sooner. */
export function planRunsReturnAt(user: AllowanceUser, now = Date.now()): number | null {
  if (!user.plan) return null
  return Math.min(addMonths(planWindowStart(user.plan.periodStart, now), 1), user.plan.periodEnd)
}

/** Why a run cannot start, in words that say what to do. Starts "No runs left" for the API. */
export function outOfRunsMessage(user: AllowanceUser, dry = false, now = Date.now()): string {
  if (hasLivePlan(user, now)) {
    const back = planRunsReturnAt(user, now)
    const day = back
      ? new Date(back).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        })
      : null
    return `No ${dry ? 'dry ' : ''}runs left this month.${day ? ` They come back on ${day}.` : ''} Add your own Anthropic key in settings to keep going before then.`
  }
  return dry
    ? 'No dry runs left. Subscribe in settings for more.'
    : `No free runs left. Subscribe in settings for ${planRunsPerMonth()} runs a month, or add your own Anthropic key.`
}

/** The paid plan's runs and dry runs each month. */
export function planRunsPerMonth(): number {
  return num('PLAN_RUNS_PER_MONTH', 60)
}
export function planDryRunsPerMonth(): number {
  return num('PLAN_DRY_RUNS_PER_MONTH', 10)
}

/** Free runs each account gets before it needs its own key, for "8 of 10" on home. */
export function freeRunsPerUser(): number {
  return num('FREE_RUNS_PER_USER', 10)
}

/**
 * Free runs an account gets back for producing no posts. Capped: each still costs an AI call, and
 * an automation that never finds anything would otherwise run for ever on Dispatchlet's key.
 */
export function emptyRunsGivenBackPerUser(): number {
  return num('EMPTY_RUNS_GIVEN_BACK_PER_USER', 10)
}

/** Live automations per account, and playbooks written a day on Dispatchlet's key. */
export function automationCap(): number {
  return num('AUTOMATIONS_PER_USER', 10)
}
export function generationsPerDay(): number {
  return num('GENERATIONS_PER_DAY', 10)
}

/** The most a day of runs may cost across every account, before scheduled runs are skipped. */
export function globalDailyCapUsd(): number {
  return num('GLOBAL_DAILY_USD_CAP', 15)
}

/** Scheduled runs that may start in the same minute before later ones move to the next minute. */
export function runsPerMinute(): number {
  return num('SCHEDULE_RUNS_PER_MINUTE', 4)
}

/** The furthest a scheduled run moves from its set time when that time is busy. */
export function scheduleSpreadMinutes(): number {
  return num('SCHEDULE_SPREAD_MINUTES', 30)
}
