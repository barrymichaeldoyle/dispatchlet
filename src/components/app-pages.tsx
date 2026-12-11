import { PageSkeleton } from './page-skeleton'
import { useAuthActions } from '@convex-dev/auth/react'
import { Link, useLocation, useNavigate, useSearch } from '@tanstack/react-router'
import { useAction, useMutation, useQuery } from 'convex/react'
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { describeCadence } from '../../convex/lib/schedule'
import { BufferMark, ChannelMark } from './brand-icons'
import { Avatar } from './nav-icons'
import { useNow } from '../lib/use-now'
import { PostText } from './post-text'
import {
  currentSubscription,
  needsInstallForPush,
  pushState,
  subscribeToPush,
  unsubscribeFromPush,
} from '../lib/push'
import { Automate } from './app-api'
import { StepArt } from './step-art'
import {
  bufferChannelUrl,
  channelProblem,
  errorText as message,
  listInWords,
  reconnectGains,
  serviceName,
  relativeWhen,
  relativeWhenInline,
  runOutcome,
  usd,
} from '../lib/format'
import { BusyLabel } from './busy-label'
import { Plan } from './app-plan'
import { Invite } from './app-invite'
import { ConfirmDialog } from './confirm-dialog'
import { FeedbackAsk } from './feedback'
import { setLeaving } from '../lib/leaving'
import { getPreference, setTheme, subscribeTheme, type ThemePreference } from '../lib/theme'

export function SignOut() {
  const { signOut } = useAuthActions()
  const [pending, setPending] = useState(false)
  return (
    <button
      type="button"
      className="app-gate-secondary"
      disabled={pending}
      onClick={() => {
        setPending(true)
        setLeaving(true)
        void signOut().catch(() => {
          setLeaving(false)
          setPending(false)
        })
      }}
    >
      <BusyLabel busy={pending} idle="Sign out" working="Signing out" />
    </button>
  )
}

/** Signs in with Buffer again from inside the app, which replaces the stored grant. */
function useReconnect() {
  const { signIn } = useAuthActions()
  const [pending, setPending] = useState(false)
  const reconnect = () => {
    setPending(true)
    void signIn('buffer', { redirectTo: window.location.pathname }).catch(() => setPending(false))
  }
  return { pending, reconnect }
}

const RECONNECT_DISMISSED_KEY = 'dispatchlet:reconnect-dismissed'

function dismissedGains(): string | null {
  try {
    return window.localStorage.getItem(RECONNECT_DISMISSED_KEY)
  } catch {
    return null
  }
}

/**
 * Shown on every app page while Dispatchlet cannot reach the person's Buffer account, or, more
 * quietly, when signing in with Buffer again would unlock something new. Dismissing the second
 * hides it until the list of things to unlock changes.
 */
export function ConnectionBanner() {
  const connection = useQuery(api.buffer.myConnection)
  const { pending, reconnect } = useReconnect()
  const [dismissed, setDismissed] = useState(dismissedGains)
  if (connection === undefined) return null
  const lost = !connection || connection.needsReauth
  const gains = connection && !lost ? reconnectGains(connection) : []
  const gainsKey = gains.join('|')
  if (!lost && (gains.length === 0 || dismissed === gainsKey)) return null
  const dismiss = () => {
    try {
      window.localStorage.setItem(RECONNECT_DISMISSED_KEY, gainsKey)
    } catch {
      // Private browsing can refuse storage; the banner just hides for this page view.
    }
    setDismissed(gainsKey)
  }
  return (
    <section className="app-banner" role="status">
      <p>
        {!connection
          ? 'Buffer isn’t connected. Connect it so Dispatchlet can post for you.'
          : lost
            ? 'Dispatchlet lost access to your Buffer account. Reconnect it to keep posting.'
            : `New: reconnect Buffer once to ${listInWords(gains)}.`}
      </p>
      <div className="app-banner-actions">
        <button type="button" className="app-gate-primary" disabled={pending} onClick={reconnect}>
          <BufferMark size={16} />
          <BusyLabel
            busy={pending}
            idle={connection ? 'Reconnect Buffer' : 'Connect Buffer'}
            working="Opening Buffer"
          />
        </button>
        {lost ? null : (
          <button type="button" className="app-gate-secondary" onClick={dismiss}>
            Not now
          </button>
        )}
      </div>
    </section>
  )
}

const STATUS_WORDS: Record<string, string> = {
  generating: 'writing the playbook',
  ready: 'off',
  active: 'on',
  paused: 'paused',
  failed: 'paused after failures',
}

type Dashboard = NonNullable<
  NonNullable<ReturnType<typeof useQuery<typeof api.automations.dashboard>>>
>

/** The home page: numbers first, then what needs a yes, each automation as a row, then the posts. */
export function AppHome() {
  const viewer = useQuery(api.users.viewer)
  const data = useQuery(api.automations.dashboard)
  const now = useNow()
  const [showAllDrafts, setShowAllDrafts] = useState(false)
  if (!viewer || data === undefined) return <PageSkeleton />
  const firstName = viewer.name?.trim().split(/\s+/)[0]
  // `?preview-empty` shows the first-visit screen on an account that has automations, for design work.
  const previewEmpty = new URLSearchParams(window.location.search).has('preview-empty')
  if (!data || !data.automations.length || previewEmpty)
    return <EmptyHome firstName={firstName} viewer={viewer} />
  const { drafts, recent, timezone } = data
  // The query read "now" when its data last changed; these follow the clock instead.
  const upcoming = data.upcoming && (data.upcoming.at ?? 0) > now ? data.upcoming : null
  const automations = data.automations.map((a) => ({
    ...a,
    running: a.running && Boolean(a.lastRun) && now - a.lastRun!.startedAt < 15 * 60_000,
  }))
  const runsLow = !viewer.ownKey && viewer.runsLeft !== null && viewer.runsLeft <= 3
  const status = homeStatus({ data: { ...data, automations }, viewer, upcoming })
  return (
    <>
      <div className="app-home-head">
        <div>
          <h1>{firstName ? `Welcome back, ${firstName}` : 'Welcome back'}</h1>
          <p className="app-home-status" data-tone={status.tone} role="status">
            <span className="app-home-status-dot" aria-hidden="true" />
            {status.text}
          </p>
        </div>
        <Link to="/app/new" className="app-gate-primary">
          New automation
        </Link>
      </div>
      <FeedbackAsk />
      <dl className="app-stats">
        <div>
          <dt>Posts this week</dt>
          <dd className="tabular">{data.postsThisWeek}</dd>
        </div>
        {/* Approvals only when there are some; at zero the status line already says all is well. */}
        {drafts.length ? (
          <div data-attention="true">
            <dt>Awaiting approval</dt>
            <dd className="tabular">
              <a href="#approvals">{drafts.length}</a>
            </dd>
          </div>
        ) : null}
        {/* With one automation its row already gives the next run; the figure earns its place
            when it says which of several goes next. */}
        {automations.length > 1 ? (
          <div>
            <dt>Next run</dt>
            <dd className="is-when" data-text={!data.nextRunAt}>
              {data.nextRunAt ? relativeWhen(data.nextRunAt, timezone) : 'Nothing scheduled'}
            </dd>
            {data.nextRunAt && data.nextRunName ? (
              <dd className="app-stats-note">{data.nextRunName}</dd>
            ) : null}
          </div>
        ) : null}
        <div data-attention={runsLow}>
          <dt>
            {viewer.ownKey ? 'Runs' : viewer.plan ? 'Runs left this month' : 'Free runs left'}
          </dt>
          {viewer.ownKey || viewer.runsLeft === null ? (
            <dd data-text="true">On your key</dd>
          ) : (
            <>
              <dd className="tabular">
                {viewer.runsLeft}
                <span className="app-stats-of"> of {viewer.runsAllowed}</span>
              </dd>
              <dd className="app-stats-meter" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.min(100, (viewer.runsLeft / Math.max(1, viewer.runsAllowed)) * 100)}%`,
                  }}
                />
              </dd>
              {runsLow ? (
                <dd className="app-stats-note">
                  {viewer.plan ? (
                    <Link to="/app/settings" hash="anthropic">
                      Add your Anthropic key
                    </Link>
                  ) : (
                    <Link to="/app/settings" hash="plan">
                      Get 60 runs a month
                    </Link>
                  )}
                </dd>
              ) : null}
            </>
          )}
        </div>
      </dl>
      {drafts.length ? (
        <section className="app-section is-plain" id="approvals">
          <h2>Awaiting approval</h2>
          <ul className="app-drafts">
            {(showAllDrafts ? drafts : drafts.slice(0, 6)).map((d) => (
              <DraftCard key={d._id} draft={d} />
            ))}
          </ul>
          {drafts.length > 6 && !showAllDrafts ? (
            <button type="button" className="app-link" onClick={() => setShowAllDrafts(true)}>
              Show all {drafts.length}
            </button>
          ) : null}
        </section>
      ) : null}
      {upcoming ? (
        <section className="app-section is-next">
          <h2>Up next</h2>
          <ul className="app-recent">
            <RecentPost post={upcoming} timezone={timezone} />
          </ul>
        </section>
      ) : null}
      <section className="app-section">
        <h2>Automations</h2>
        <ul className="app-rows">
          {automations.map((a) => (
            <AutomationRow key={a._id} a={a} timezone={timezone} />
          ))}
        </ul>
      </section>
      <section className="app-section">
        <h2>Recent posts</h2>
        {recent.length ? (
          <ul className="app-recent">
            {recent.map((p) => (
              <RecentPost key={p._id} post={p} timezone={timezone} />
            ))}
          </ul>
        ) : (
          <p className="app-muted">
            Nothing has gone to Buffer in the last week. Posts show up here as soon as a run sends
            them.
          </p>
        )}
      </section>
    </>
  )
}

/**
 * One line under the greeting: the most pressing thing first, or that all is well and when the
 * next post goes out.
 */
function homeStatus({
  data,
  viewer,
  upcoming,
}: {
  data: Dashboard
  viewer: Viewer
  upcoming: Dashboard['upcoming'] | null
}): {
  tone: 'ok' | 'warn' | 'idle'
  text: string
} {
  // A failed automation with no playbook never ran: its playbook could not be written.
  const unwritten = data.automations.filter((a) => a.status === 'failed' && !a.canRun)
  const failing = data.automations.filter((a) => a.status === 'failed' && a.canRun)
  if (failing.length === 1)
    return { tone: 'warn', text: `${failing[0]!.name} stopped after failed runs. Take a look.` }
  if (failing.length > 1)
    return { tone: 'warn', text: `${failing.length} automations stopped after failed runs.` }
  if (unwritten.length)
    return {
      tone: 'warn',
      text: `The playbook for ${unwritten[0]!.name} could not be written. Open it to try again.`,
    }
  if (viewer.keyInvalid)
    return { tone: 'warn', text: 'Anthropic turned down your key. Update it in settings.' }
  if (!viewer.ownKey && viewer.runsLeft === 0)
    return {
      tone: 'warn',
      text: viewer.plan
        ? 'This month’s runs are used up. They come back next month, or add your Anthropic key.'
        : 'Your free runs are used up. Subscribe in settings to keep going.',
    }
  if (data.drafts.length)
    return {
      tone: 'warn',
      text: `${data.drafts.length} ${data.drafts.length === 1 ? 'post is' : 'posts are'} waiting for your approval.`,
    }
  const upcomingAt = upcoming?.at
  if (upcomingAt)
    return {
      tone: 'ok',
      text: `All good. The next post goes out ${relativeWhenInline(upcomingAt, data.timezone)}.`,
    }
  if (data.nextRunAt)
    return {
      tone: 'ok',
      text: `All good. ${data.nextRunName ?? 'The next run'} runs ${relativeWhenInline(data.nextRunAt, data.timezone)}.`,
    }
  return { tone: 'idle', text: 'Nothing is scheduled. Turn an automation on to start posting.' }
}

const POST_STATES: Record<string, string> = {
  queued: 'In the Buffer queue',
  scheduled: 'Scheduled',
  publishing: 'Sending',
  sent: 'Posted',
  failed: 'Failed in Buffer',
}

/** One post that went to Buffer: where, when, what it says, and where to see it. */
function RecentPost({ post, timezone }: { post: Dashboard['recent'][number]; timezone: string }) {
  const state = POST_STATES[post.status] ?? post.status
  const when = post.at ?? post.createdAt
  const prefix = post.status === 'sent' ? '' : post.at ? 'for ' : 'added '
  return (
    <li className="app-recent-post" data-status={post.status}>
      <p className="app-recent-head">
        <Avatar src={post.channelAvatar} size={28} badge>
          <ChannelMark channel={serviceName(post.service)} size={post.channelAvatar ? 9 : 14} />
        </Avatar>
        <strong>{post.channelName}</strong>
        <span className="app-recent-state">{state}</span>
        <span className="app-muted">
          {prefix ? `${prefix}${relativeWhenInline(when, timezone)}` : relativeWhen(when, timezone)}
        </span>
      </p>
      <PostText text={post.text} className="app-draft-text app-recent-text" />
      <p className="app-recent-links">
        <a
          href={bufferChannelUrl(post.channelId, post.status, post.bufferPostId)}
          target="_blank"
          rel="noreferrer"
          className="app-link"
        >
          Open in Buffer
          <span className="visually-hidden">
            {`: the ${post.channelName} post, ${relativeWhenInline(when, timezone)}, in a new tab`}
          </span>
        </a>
        <Link
          to="/app/a/$id/runs/$runId"
          params={{ id: post.automationId, runId: post.runId }}
          className="app-link"
        >
          From {post.automationName}
        </Link>
      </p>
    </li>
  )
}

/** A draft as it will look on its channel, with Approve right there. */
/**
 * Edits a draft's text in place before it is approved. The count follows the service's own rules
 * (a link is 23 characters on X), so what fits here fits in Buffer.
 */
export function DraftEditor({
  postId,
  text,
  service,
  limit,
  onDone,
}: {
  postId: Id<'posts'>
  text: string
  service: string
  limit: number
  onDone: () => void
}) {
  const id = useId()
  const edit = useAction(api.runs.editDraft)
  const [value, setValue] = useState(text)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const length = draftLength(value, service)
  const over = length > limit
  const unchanged = value.trim() === text.trim()
  return (
    <form
      className="app-draft-editor"
      onSubmit={(e) => {
        e.preventDefault()
        setBusy(true)
        setError(null)
        edit({ postId, text: value })
          .then(() => onDone())
          .catch((reason: unknown) => {
            setError(message(reason, 'Not saved.'))
            setBusy(false)
          })
      }}
    >
      <label htmlFor={id} className="visually-hidden">
        Post text
      </label>
      <textarea
        id={id}
        className="app-select"
        rows={Math.min(10, Math.max(3, Math.ceil(value.length / 60) + 1))}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        autoFocus
      />
      <p className="app-muted tabular" data-over={over} aria-live="polite">
        {length} of {limit} characters{over ? `, ${length - limit} too many` : ''}
      </p>
      <div className="app-gate-actions">
        <button
          type="submit"
          className="app-gate-primary"
          disabled={busy || over || unchanged || !value.trim()}
        >
          <BusyLabel busy={busy} idle="Save" working="Saving" />
        </button>
        <button type="button" className="app-gate-secondary" disabled={busy} onClick={onDone}>
          Cancel
        </button>
      </div>
      {error ? (
        <p className="app-connection-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  )
}

/** The length a service counts: X wraps every link in a 23-character t.co link. */
function draftLength(text: string, service: string): number {
  const trimmed = text.trim()
  if (service === 'twitter') return [...trimmed.replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length
  return [...trimmed].length
}

function DraftCard({ draft }: { draft: Dashboard['drafts'][number] }) {
  const approve = useAction(api.runs.approve)
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'failed'>('idle')
  const [note, setNote] = useState('')
  const [editing, setEditing] = useState(false)
  if (editing)
    return (
      <li className="app-draft">
        <p className="app-draft-head">
          <span className="app-draft-avatar" aria-hidden="true">
            <ChannelMark channel={serviceName(draft.service)} size={14} />
          </span>
          <strong>{draft.channelName}</strong>
          <span className="app-muted">Editing the draft</span>
        </p>
        <DraftEditor
          postId={draft._id}
          text={draft.text}
          service={draft.service}
          limit={draft.limit}
          onDone={() => setEditing(false)}
        />
      </li>
    )
  return (
    <li className="app-draft">
      <p className="app-draft-head">
        <span className="app-draft-avatar" aria-hidden="true">
          <ChannelMark channel={serviceName(draft.service)} size={14} />
        </span>
        <strong>{draft.channelName}</strong>
        <span className="app-muted">Draft</span>
      </p>
      <PostText text={draft.text} />
      <div className="app-gate-actions">
        {state === 'done' ? (
          <span className="app-draft-done">{note}</span>
        ) : (
          <button
            type="button"
            className="app-gate-primary"
            disabled={state === 'working'}
            onClick={() => {
              setState('working')
              approve({ postId: draft._id })
                .then((reply) => {
                  setState('done')
                  setNote(reply)
                })
                .catch((reason: unknown) => {
                  setState('failed')
                  setNote(message(reason, 'Not approved.'))
                })
            }}
          >
            <BusyLabel busy={state === 'working'} idle="Approve" working="Approving" />
          </button>
        )}
        <a
          href={bufferChannelUrl(draft.channelId, 'draft', draft.bufferPostId)}
          target="_blank"
          rel="noreferrer"
          className="app-gate-secondary app-buffer-link"
        >
          <BufferMark size={14} />
          Open in Buffer
        </a>
        {state === 'done' ? null : (
          <button type="button" className="app-link" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        <Link
          to="/app/a/$id/runs/$runId"
          params={{ id: draft.automationId, runId: draft.runId }}
          className="app-link"
        >
          See the run
        </Link>
        {state === 'failed' ? <span className="app-connection-error">{note}</span> : null}
      </div>
    </li>
  )
}

const DAY = 86_400_000

/**
 * The last seven days as cells: posts as a count in pine, a run with no post as a dot, a failed
 * run in the danger colour, today outlined. Days are named in three letters so two Tuesdays
 * and Thursdays can't be confused, and the full date is in the tooltip.
 */
function WeekStrip({
  automationId,
  postTimes,
  weekRuns,
  timezone,
}: {
  automationId: Id<'automations'>
  postTimes: number[]
  weekRuns: Dashboard['automations'][number]['weekRuns']
  timezone: string
}) {
  const now = useNow()
  const dayKey = (at: number) =>
    new Date(at).toLocaleDateString('en-GB', { timeZone: timezone, day: 'numeric', month: 'short' })
  const days = Array.from({ length: 7 }, (_, i) => {
    const at = now - (6 - i) * DAY
    const key = dayKey(at)
    const posts = postTimes.filter((t) => dayKey(t) === key).length
    const runs = weekRuns.filter((r) => dayKey(r.at) === key).sort((x, y) => y.at - x.at)
    const failed = runs.some((r) => r.status === 'failed')
    // The day opens its latest run that did something: a failure, or else the newest.
    const run = runs.find((r) => r.status === 'failed' && posts === 0) ?? runs[0] ?? null
    return {
      run,
      key,
      label: new Date(at).toLocaleDateString('en-GB', { timeZone: timezone, weekday: 'short' }),
      full: new Date(at).toLocaleDateString('en-GB', {
        timeZone: timezone,
        weekday: 'long',
        day: 'numeric',
        month: 'short',
      }),
      posts,
      ran: runs.length > 0,
      failed: failed && posts === 0,
      today: i === 6,
    }
  })
  const describe = (d: (typeof days)[number]) =>
    d.posts
      ? `${d.posts} ${d.posts === 1 ? 'post' : 'posts'}`
      : d.failed
        ? 'run failed'
        : d.ran
          ? 'ran, nothing posted'
          : 'no run'
  return (
    <div className="app-week-wrap">
      <span className="app-week-caption">Last 7 days</span>
      <ol className="app-week" aria-label="Posts in the last seven days">
        {days.map((d) => (
          <li
            key={d.key}
            data-today={d.today}
            data-posts={d.posts > 0}
            data-ran={d.ran}
            data-failed={d.failed}
            title={`${d.today ? 'Today' : d.full}: ${describe(d)}`}
          >
            <span className="app-week-day" aria-hidden="true">
              {d.today ? 'Today' : d.label}
            </span>
            {d.run ? (
              <Link
                to="/app/a/$id/runs/$runId"
                params={{ id: automationId, runId: d.run._id }}
                className="app-week-count tabular"
                aria-label={`${d.full}: ${describe(d)}. Open the run.`}
              >
                {d.posts > 0 ? d.posts : d.failed ? '!' : '·'}
              </Link>
            ) : (
              <>
                <span className="app-week-count tabular" aria-hidden="true">
                  {d.posts > 0 ? d.posts : ''}
                </span>
                <span className="visually-hidden">{`${d.full}: ${describe(d)}`}</span>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

function AutomationRow({ a, timezone }: { a: Dashboard['automations'][number]; timezone: string }) {
  return (
    <li className="app-row" data-status={a.status}>
      <div className="app-row-name">
        <Link to="/app/a/$id" params={{ id: a._id }} className="app-row-title">
          {a.name}
        </Link>
        <span className="app-muted">{describeCadence(a.cadence)}</span>
        <RowActions a={a} />
      </div>
      <div className="app-row-last">
        {a.lastRun ? (
          <>
            <span className="app-muted">
              Last {a.lastRun.kind === 'dry' ? 'dry run' : 'run'} ·{' '}
              <Link
                to="/app/a/$id/runs/$runId"
                params={{ id: a._id, runId: a.lastRun._id }}
                className="app-row-run"
              >
                {relativeWhen(a.lastRun.startedAt, a.timezone)}
              </Link>
            </span>
            <span data-status={a.lastRun.status}>
              {!a.lastRun.finished
                ? 'Running now.'
                : a.lastRun.status === 'done'
                  ? runOutcome(a.lastRun.kind, a.lastRun.kept, a.lastRun.found, a.lastRun.outcome)
                  : a.lastRun.note}
            </span>
          </>
        ) : (
          <span className="app-muted">No runs yet. Try a dry run.</span>
        )}
      </div>
      <WeekStrip
        automationId={a._id}
        postTimes={a.postTimes}
        weekRuns={a.weekRuns}
        timezone={timezone}
      />
      <div className="app-row-next">
        {a.status === 'active' && a.nextRunAt ? (
          <>
            <span className="app-muted">Next run</span>
            <strong>{relativeWhen(a.nextRunAt, a.timezone)}</strong>
          </>
        ) : (
          <>
            <span className="app-muted">Status</span>
            <strong>
              {a.status === 'failed' && !a.canRun
                ? 'playbook not written'
                : (STATUS_WORDS[a.status] ?? a.status)}
            </strong>
          </>
        )}
      </div>
    </li>
  )
}

/** Run now and pause or resume, right on the row, so the common jobs skip the automation page. */
function RowActions({ a }: { a: Dashboard['automations'][number] }) {
  const trigger = useMutation(api.runs.trigger)
  const setStatus = useMutation(api.automations.setStatus)
  const navigate = useNavigate()
  const [busy, setBusy] = useState<'run' | 'status' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The same query the page already holds, so this costs nothing extra.
  const viewer = useQuery(api.users.viewer)
  if (!a.canRun) return null
  // Out of free runs, the server would only refuse: the status line above says why.
  const noRuns = Boolean(viewer && !viewer.ownKey && viewer.runsLeft === 0)
  const act = (name: 'run' | 'status', work: () => Promise<unknown>) => {
    setBusy(name)
    setError(null)
    work()
      .catch((reason: unknown) => setError(message(reason, 'That did not work. Try again.')))
      .finally(() => setBusy(null))
  }
  const on = a.status === 'active'
  return (
    <span className="app-row-actions">
      <button
        type="button"
        className="app-link"
        disabled={busy !== null || a.running || noRuns}
        title={noRuns ? 'No runs left. See Plan in settings.' : undefined}
        onClick={() =>
          act('run', () =>
            trigger({ automationId: a._id, dry: false }).then((runId) =>
              navigate({ to: '/app/a/$id/runs/$runId', params: { id: a._id, runId } }),
            ),
          )
        }
      >
        <BusyLabel
          busy={busy === 'run'}
          idle={a.running ? 'Running' : 'Run now'}
          working="Starting"
        />
        <span className="visually-hidden"> {a.name}</span>
      </button>
      <button
        type="button"
        className="app-link"
        disabled={busy !== null}
        onClick={() =>
          act('status', () => setStatus({ id: a._id, status: on ? 'paused' : 'active' }))
        }
      >
        <BusyLabel
          busy={busy === 'status'}
          idle={on ? 'Pause' : a.status === 'ready' ? 'Turn on' : 'Resume'}
          working={on ? 'Pausing' : 'Turning on'}
        />
        <span className="visually-hidden"> {a.name}</span>
      </button>
      {error ? (
        <span className="app-connection-error" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  )
}

type Viewer = NonNullable<ReturnType<typeof useQuery<typeof api.users.viewer>>>

/** The first visit: what happens next, as three drawings and one button, not a wall of text. */
function EmptyHome({ firstName, viewer }: { firstName: string | undefined; viewer: Viewer }) {
  return (
    <div className="app-empty">
      <h1>{firstName ? `Welcome, ${firstName}` : 'Welcome'}</h1>
      <p className="app-empty-lead">Your first automation takes about three minutes.</p>
      <ol className="app-empty-steps">
        <li>
          <StepArt kind="brief" />
          <h2>Answer seven questions</h2>
          <p>What to research, where to post, when.</p>
        </li>
        <li>
          <StepArt kind="playbook" />
          <h2>Get a playbook</h2>
          <p>Written from your sources. Edit anything.</p>
        </li>
        <li>
          <StepArt kind="repeat" />
          <h2>Dry run or go live</h2>
          <p>See what it would post first, or start for real.</p>
        </li>
      </ol>
      <div className="app-gate-actions">
        <Link to="/app/new" className="app-gate-primary">
          Create your first automation
        </Link>
      </div>
      {!viewer.ownKey ? (
        <p className="app-muted app-empty-note">
          {viewer.runsLeft} free runs and {viewer.dryRunsLeft} dry runs are on the house.
        </p>
      ) : null}
    </div>
  )
}

/** Settings in two parts: what everyone uses, and what only someone wiring Dispatchlet up does. */
const GENERAL_SECTIONS = [
  ['account', 'Account'],
  ['plan', 'Plan'],
  ['invite', 'Invite friends'],
  ['buffer', 'Buffer'],
  ['usage', 'Usage'],
  ['notifications', 'Notifications'],
  ['appearance', 'Appearance'],
  ['anthropic', 'Anthropic key'],
  ['timezone', 'Time zone'],
  ['delete', 'Delete account'],
] as const
const DEVELOPER_SECTIONS = [
  ['api', 'API tokens'],
  ['assistant', 'AI assistants'],
  ['webhooks', 'Webhooks'],
  ['hooks', 'Inbound hooks'],
] as const
const DEVELOPER_IDS = new Set<string>(DEVELOPER_SECTIONS.map(([id]) => id))

/**
 * Which settings section is at the top of the screen, for the index beside them. A section the
 * person picked (a tap in the index, or a link such as #timezone) counts until they scroll
 * themselves, since one near the end of the page never reaches the top to be seen there.
 */
function useCurrentSection(ids: readonly string[]): [string, (id: string) => void] {
  const [current, setCurrent] = useState<string>(ids[0] ?? '')
  const [picked, setPicked] = useState<string | null>(() => {
    const hash =
      typeof window === 'undefined' ? '' : decodeURIComponent(window.location.hash.slice(1))
    return ids.includes(hash) ? hash : null
  })
  useEffect(() => {
    if (!picked) return
    const release = () => setPicked(null)
    const events = ['wheel', 'touchmove', 'keydown'] as const
    // Not on this tick, so the key or tap that picked it does not release it at once.
    const timer = window.setTimeout(() => {
      for (const e of events) window.addEventListener(e, release, { passive: true, once: true })
    }, 0)
    return () => {
      window.clearTimeout(timer)
      for (const e of events) window.removeEventListener(e, release)
    }
  }, [picked])
  useEffect(() => {
    // The last section whose top has passed a line 30% down the screen, or the first one when
    // none has (the top of the page).
    let frame = 0
    const update = () => {
      frame = 0
      const line = window.innerHeight * 0.3
      let found = ids[0] ?? ''
      for (const id of ids) {
        const el = document.getElementById(id)
        if (el && el.getBoundingClientRect().top <= line) found = id
      }
      setCurrent(found)
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ids])
  return [picked ?? current, setPicked]
}

/**
 * A link such as /app/settings#webhooks arrives before the sections exist (they appear once
 * sign-in finishes), so the browser's own jump finds nothing. Scroll once they are there, and
 * hold the section in place while rows above it load, until the person scrolls themselves.
 */
function useScrollToHash() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    if (!id) return
    const hold = { timer: 0, stopped: false }
    const started = performance.now()
    // Every 100ms, for a few seconds: if the section is not at the top, put it there. This
    // outlasts the router's own scroll reset and rows loading above the section.
    const tick = () => {
      if (hold.stopped) return
      const target = document.getElementById(id)
      const page = document.scrollingElement ?? document.documentElement
      const atBottom = window.scrollY + window.innerHeight >= page.scrollHeight - 1
      // Measured from where the section should sit: below the sticky chips on narrow screens.
      const offset = target
        ? target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop)
        : 0
      // A section near the end cannot reach the top; at the bottom of the page it is as close as it gets.
      if (target && Math.abs(offset) > 30 && !(atBottom && offset > 0))
        // Instant: arriving at a link should land, not animate, and the site's smooth scrolling
        // does not run at all in a background tab.
        target.scrollIntoView({ block: 'start', behavior: 'instant' })
      if (performance.now() - started < 8000) hold.timer = window.setTimeout(tick, 100)
    }
    const stop = () => {
      hold.stopped = true
      window.clearTimeout(hold.timer)
      for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const)
        window.removeEventListener(e, stop)
    }
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const)
      window.addEventListener(e, stop, { passive: true })
    tick()
    return stop
  }, [])
}

function SettingsIndex({ sections }: { sections: ReadonlyArray<readonly [string, string]> }) {
  useScrollToHash()
  const ids = useMemo(() => sections.map(([id]) => id), [sections])
  const [current, pick] = useCurrentSection(ids)
  const list = useRef<HTMLOListElement>(null)
  // When the index is a sideways row, keep the marked section's chip in view.
  useEffect(() => {
    const ol = list.current
    const chip = ol?.querySelector<HTMLElement>(`a[href="#${current}"]`)
    if (!ol || !chip || ol.scrollWidth <= ol.clientWidth) return
    const left = chip.getBoundingClientRect().left - ol.getBoundingClientRect().left + ol.scrollLeft
    if (left < ol.scrollLeft || left + chip.offsetWidth > ol.scrollLeft + ol.clientWidth) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ol.scrollTo({ left: left - 16, behavior: still ? 'instant' : 'smooth' })
    }
  }, [current])
  return (
    <nav className="settings-index" aria-label="Settings sections">
      <ol ref={list}>
        {sections.map(([id, label]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current === id ? 'true' : undefined}
              onClick={() => pick(id)}
            >
              {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** A named stop in settings, for the index and for links into it (such as #api). */
function Anchor({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div id={id} className="settings-anchor">
      {children}
    </div>
  )
}

export function AppSettings() {
  const viewer = useQuery(api.users.viewer)
  // Invites only show once paid plans are open; the index lists what the page shows.
  const invitesOn = useQuery(api.referrals.mine)?.enabled === true
  const generalSections = useMemo(
    () => GENERAL_SECTIONS.filter(([id]) => id !== 'invite' || invitesOn),
    [invitesOn],
  )
  // ?tab=developers, or a link straight to one of its sections (/app/settings#api).
  const tabParam = useSearch({ strict: false, select: (search) => search.tab })
  const hash = useLocation({ select: (location) => location.hash })
  const tab: 'general' | 'developers' =
    tabParam === 'developers' || (!tabParam && DEVELOPER_IDS.has(hash.replace('#', '')))
      ? 'developers'
      : 'general'
  // Every section's data, asked for here too (Convex shares the subscriptions), so the page
  // appears once, whole, instead of sections popping in and pushing each other down.
  const sectionData = [
    useQuery(api.buffer.myConnection),
    useQuery(api.users.usage),
    useQuery(api.users.ownerTotals),
    useQuery(api.push.config),
    useQuery(api.tokens.list),
    useQuery(api.webhooks.list),
    useQuery(api.hooks.list),
    useQuery(api.automations.list),
  ]
  if (!viewer || sectionData.some((value) => value === undefined))
    return <PageSkeleton figures={false} />
  return (
    <>
      <h1>Settings</h1>
      <nav className="app-tabs app-settings-tabs" aria-label="Settings">
        <Link
          to="/app/settings"
          search={{}}
          aria-current={tab === 'general' ? 'page' : undefined}
          // Exact, search included: General's empty search is otherwise a subset of ?tab=developers.
          activeOptions={{ exact: true }}
          activeProps={{}}
        >
          General
        </Link>
        <Link
          to="/app/settings"
          search={{ tab: 'developers' }}
          aria-current={tab === 'developers' ? 'page' : undefined}
          activeOptions={{ exact: true }}
          activeProps={{}}
        >
          Developers
        </Link>
      </nav>
      <div className="settings-layout">
        <SettingsIndex sections={tab === 'developers' ? DEVELOPER_SECTIONS : generalSections} />
        <div className="settings-main">
          {tab === 'developers' ? (
            <>
              <p className="app-muted settings-intro">
                For connecting Dispatchlet to your own tools: API tokens, AI assistants over MCP,
                webhooks out and hooks in. <a href="/docs/api">The API docs</a>.
              </p>
              <Automate timezone={viewer.timezone ?? 'UTC'} />
            </>
          ) : (
            <>
              <Anchor id="account">
                <section
                  className="app-section app-settings-account"
                  aria-labelledby="account-title"
                >
                  <h2 id="account-title">Account</h2>
                  <p>
                    {viewer.name ?? 'Your Buffer account'}
                    {viewer.email ? (
                      <>
                        <br />
                        <span className="app-muted">{viewer.email}</span>
                      </>
                    ) : null}
                  </p>
                  <p className="app-muted">Your name and email come from Buffer.</p>
                  <SignOut />
                </section>
              </Anchor>
              <Anchor id="plan">
                <Plan />
              </Anchor>
              <Anchor id="invite">
                <Invite />
              </Anchor>
              <Anchor id="buffer">
                <BufferConnection />
              </Anchor>
              <Anchor id="usage">
                <Usage />
                <OwnerTotals />
              </Anchor>
              <Anchor id="notifications">
                <EmailPrefs />
              </Anchor>
              <Anchor id="appearance">
                <Appearance />
              </Anchor>
              <Anchor id="anthropic">
                <AnthropicKey
                  ownKey={viewer.ownKey}
                  invalid={viewer.keyInvalid}
                  plan={viewer.plan}
                  runsLeft={viewer.runsLeft}
                  dryRunsLeft={viewer.dryRunsLeft}
                />
              </Anchor>
              <Anchor id="timezone">
                <TimezoneSetting value={viewer.timezone} />
              </Anchor>
              <Anchor id="delete">
                <DeleteAccount />
              </Anchor>
            </>
          )}
        </div>
      </div>
    </>
  )
}

const WINDOW_NAMES: Record<string, string> = {
  '15min': '15 minutes',
  '1day': 'day',
  '30days': '30 days',
}

/** The connected Buffer account: channels, sync, disconnect, and the API calls left. */
function BufferConnection() {
  const connection = useQuery(api.buffer.myConnection)
  const sync = useAction(api.buffer.syncChannels)
  const disconnect = useAction(api.buffer.disconnect)
  const [syncing, setSyncing] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { pending: reconnecting, reconnect } = useReconnect()
  if (connection === undefined) return null
  const canPost = connection?.scope.includes('posts:write') ?? false
  const gains = connection && !connection.needsReauth && canPost ? reconnectGains(connection) : []
  const status = !connection
    ? 'Not connected.'
    : connection.needsReauth
      ? 'Buffer stopped accepting Dispatchlet’s access. Reconnect it to keep posting.'
      : !canPost
        ? 'Connected without posting access. Reconnect to grant it.'
        : connection.canRefresh
          ? 'Connected with posting access. The access renews itself.'
          : 'Connected with posting access, but Buffer did not issue a refresh token, so it lasts about an hour.'
  return (
    <section className="app-section app-connection" aria-labelledby="connection-title">
      <h2 id="connection-title">Buffer</h2>
      <p>{status}</p>
      {gains.length > 0 ? (
        <p>{`Reconnect once to ${listInWords(gains)}: Buffer now lets Dispatchlet ask for that.`}</p>
      ) : null}
      {connection && connection.channels.length > 0 ? (
        <ul>
          {connection.channels.map((channel) => (
            <li key={channel.channelId} data-usable={channel.usable}>
              <ChannelMark channel={serviceName(channel.service)} size={14} />
              <span>{channel.name}</span>
              {channel.usable ? null : (
                <span className="app-connection-note">
                  {channelProblem(channel.problem, channel.service)}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : connection ? (
        <p className="app-muted">No text channels synced yet.</p>
      ) : null}
      {!connection || connection.needsReauth || !canPost || gains.length > 0 ? (
        <div className="app-gate-actions">
          <button
            type="button"
            className="app-gate-primary"
            disabled={reconnecting}
            onClick={reconnect}
          >
            <BufferMark size={16} />
            <BusyLabel
              busy={reconnecting}
              idle={connection ? 'Reconnect Buffer' : 'Connect Buffer'}
              working="Opening Buffer"
            />
          </button>
        </div>
      ) : null}
      {connection ? (
        <div className="app-gate-actions">
          {connection.needsReauth ? null : (
            <button
              type="button"
              className="app-gate-secondary"
              disabled={syncing}
              onClick={() => {
                setSyncing(true)
                setError(null)
                sync()
                  .catch((reason: unknown) => setError(message(reason, 'Sync failed.')))
                  .finally(() => setSyncing(false))
              }}
            >
              <BusyLabel busy={syncing} idle="Sync channels" working="Syncing channels" />
            </button>
          )}
          <button
            type="button"
            className="app-gate-secondary"
            onClick={() => setConfirmDisconnect(true)}
          >
            Disconnect Buffer
          </button>
        </div>
      ) : null}
      {confirmDisconnect ? (
        <ConfirmDialog
          title="Disconnect Buffer?"
          confirmLabel="Disconnect"
          workingLabel="Disconnecting"
          danger
          busy={disconnecting}
          error={error}
          onCancel={() => {
            setConfirmDisconnect(false)
            setError(null)
          }}
          onConfirm={() => {
            setDisconnecting(true)
            setError(null)
            disconnect()
              .then(() => setConfirmDisconnect(false))
              .catch((reason: unknown) => setError(message(reason, 'Disconnect failed.')))
              .finally(() => setDisconnecting(false))
          }}
        >
          <p>Nothing reaches Buffer until you connect it again.</p>
        </ConfirmDialog>
      ) : null}
      {error ? (
        <p className="app-connection-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}

/** This month’s runs and posts, plus provider usage for accounts with their own key. */
function Usage() {
  const usage = useQuery(api.users.usage)
  if (!usage) return null
  return (
    <section className="app-section" aria-labelledby="usage-title">
      <h2 id="usage-title">Usage in {usage.month}</h2>
      <table className="app-table app-usage">
        <tbody>
          <tr>
            <th>Runs</th>
            <td className="tabular">{usage.runs}</td>
          </tr>
          <tr>
            <th>Dry runs</th>
            <td className="tabular">{usage.dryRuns}</td>
          </tr>
          {usage.ownKey ? (
            <tr>
              <th>AI provider cost</th>
              <td className="tabular">{usd(usage.costUsd)}</td>
            </tr>
          ) : null}
          {usage.posts.map((p) => (
            <tr key={p.channel}>
              <th>Posts on {p.channel}</th>
              <td className="tabular">{p.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {usage.ownKey ? (
        <p className="app-muted">
          Recorded AI usage, not a Dispatchlet bill. Runs on your own key are billed directly by
          Anthropic.
        </p>
      ) : null}
    </section>
  )
}

/** Only the owner sees this: this month across every account. */
/** How the API, assistants, webhooks and hooks are being used, across every account. */
function OutsideUse({
  o,
}: {
  o: {
    tokens: number
    assistants: number
    tokensUsedThisMonth: number
    runsFromApi: number
    runsFromMcp: number
    runsFromHooks: number
    webhooks: number
    deliveries: number
    deliveriesOk: number
    hooks: number
  }
}) {
  const rows: [string, string][] = [
    ['API tokens', `${o.tokens}`],
    ['Assistants connected', `${o.assistants}`],
    ['Tokens used this month', `${o.tokensUsedThisMonth}`],
    ['Runs started from the API', `${o.runsFromApi}`],
    ['Runs started by an assistant', `${o.runsFromMcp}`],
    ['Runs started by a hook', `${o.runsFromHooks}`],
    ['Webhooks on', `${o.webhooks}`],
    ['Deliveries this month', o.deliveries ? `${o.deliveriesOk} of ${o.deliveries} arrived` : '0'],
    ['Inbound hooks', `${o.hooks}`],
  ]
  return (
    <>
      <h3 className="app-subhead">From outside the app</h3>
      <table className="app-table app-usage">
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th>{label}</th>
              <td className="tabular">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/**
 * Buffer's call budget for the app, which every account shares (Buffer limits per app client).
 * An operations figure for the owner, so it lives in the owner-only card.
 */
function BufferBudget() {
  const connection = useQuery(api.buffer.myConnection)
  const budget = connection?.budget
  if (!budget?.length) return null
  return (
    <>
      <h3 className="app-subhead">Buffer API calls left</h3>
      <table className="app-table app-usage app-budget-table">
        <tbody>
          {budget.map((w) => (
            <tr key={w.name}>
              <th>Per {WINDOW_NAMES[w.name] ?? w.name}</th>
              <td className="tabular">
                {Math.max(w.remaining, 0).toLocaleString('en-US')} of{' '}
                {w.limit.toLocaleString('en-US')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function OwnerTotals() {
  const t = useQuery(api.users.ownerTotals)
  if (!t) return null
  return (
    <section className="app-section" aria-labelledby="owner-title">
      <h2 id="owner-title">Every account, this month</h2>
      <table className="app-table app-usage">
        <tbody>
          <tr>
            <th>Accounts</th>
            <td className="tabular">
              {t.accounts}
              {t.withKey ? ` (${t.withKey} with their own key)` : ''}
            </td>
          </tr>
          <tr>
            <th>Automations</th>
            <td className="tabular">
              {t.automations}
              {t.active ? ` (${t.active} enabled)` : ''}
            </td>
          </tr>
          <tr>
            <th>Runs</th>
            <td className="tabular">
              {t.runs}
              {t.failed ? ` (${t.failed} failed)` : ''}
            </td>
          </tr>
          <tr>
            <th>AI cost</th>
            <td className="tabular">${t.costUsd.toFixed(2)}</td>
          </tr>
          <tr>
            <th>Cost per finished run</th>
            <td className="tabular">${t.costPerRunUsd.toFixed(3)}</td>
          </tr>
          <tr>
            <th>Posts in Buffer</th>
            <td className="tabular">
              {t.posts}
              {t.sent ? ` (${t.sent} sent)` : ''}
            </td>
          </tr>
        </tbody>
      </table>
      <OutsideUse o={t.outside} />
      <BufferBudget />
      <p className="app-muted">Only you see this. It is what pricing will be worked out from.</p>
    </section>
  )
}

const PREFS: [string, string, string][] = [
  [
    'every',
    'After every run that creates posts',
    'What was posted or saved, with approve links for drafts.',
  ],
  ['drafts', 'Only when drafts are waiting', 'Nothing for runs that went straight into the queue.'],
  [
    'problems',
    'Only when something goes wrong',
    'A failed run, a paused automation, lost Buffer access.',
  ],
  [
    'never',
    'Never',
    'You check the run log yourself. Account emails, like lost Buffer access, still come.',
  ],
]

function EmailPrefs() {
  const usage = useQuery(api.users.usage)
  const save = useMutation(api.users.setEmailPrefs)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  if (!usage) return null
  const run = (change: Parameters<typeof save>[0]) => {
    setState('saving')
    save(change)
      .then(() => setState('saved'))
      .catch(() => setState('failed'))
  }
  return (
    <section className="app-section" aria-labelledby="notify-title">
      <h2 id="notify-title">Notifications</h2>
      <p className="app-muted" id="notify-when">
        When to tell you
      </p>
      <div role="radiogroup" aria-labelledby="notify-when">
        <ul className="app-choices">
          {PREFS.map(([value, title, detail]) => (
            <li key={value} data-checked={usage.emailPrefs === value}>
              <label>
                <input
                  type="radio"
                  name="emailPrefs"
                  checked={usage.emailPrefs === value}
                  onChange={() => run({ prefs: value })}
                />
                <span>{title}</span>
                <span className="app-muted">{detail}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <p className="app-muted" id="notify-how">
        How to tell you
      </p>
      <div role="group" aria-labelledby="notify-how">
        <ul className="app-choices">
          <li
            data-checked={usage.emailEnabled && usage.emailPrefs !== 'never'}
            data-off={usage.emailPrefs === 'never' || undefined}
          >
            <label>
              <input
                type="checkbox"
                // Under Never no run email goes out, so a tick here would promise one.
                disabled={usage.emailPrefs === 'never'}
                checked={usage.emailEnabled && usage.emailPrefs !== 'never'}
                onChange={(e) => run({ emailEnabled: e.target.checked })}
              />
              <span>Email</span>
              <span className="app-muted">
                {usage.emailPrefs === 'never'
                  ? 'Off while you chose Never above.'
                  : usage.emailPrefs === 'problems'
                    ? 'Only when something goes wrong; drafts are not emailed.'
                    : 'With approve links for drafts.'}
              </span>
            </label>
          </li>
          <PushChoice />
        </ul>
      </div>
      <p className="app-muted" id="notify-news">
        News from Dispatchlet
      </p>
      <div role="group" aria-labelledby="notify-news">
        <ul className="app-choices">
          <li data-checked={usage.productUpdates}>
            <label>
              <input
                type="checkbox"
                checked={usage.productUpdates}
                onChange={(e) => run({ productUpdates: e.target.checked })}
              />
              <span>Product updates</span>
              <span className="app-muted">
                A few emails a year about new features and offers. Each has an unsubscribe link.
              </span>
            </label>
          </li>
        </ul>
      </div>
      <p className="app-muted" role="status">
        {state === 'saving'
          ? 'Saving'
          : state === 'saved'
            ? 'Saved'
            : state === 'failed'
              ? 'Not saved. Try again.'
              : ''}
      </p>
    </section>
  )
}

/** Push on this device: a checkbox that asks the browser, then hands the subscription to Convex. */
function PushChoice() {
  const config = useQuery(api.push.config)
  const devices = useQuery(api.push.mine)
  const subscribe = useMutation(api.push.subscribe)
  const unsubscribe = useMutation(api.push.unsubscribe)
  const sendTest = useMutation(api.push.sendTest)
  const [here, setHere] = useState<boolean | null>(null)
  const [support, setSupport] = useState<ReturnType<typeof pushState>>(() => pushState())
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    void currentSubscription().then((s) => setHere(Boolean(s)))
  }, [])
  const others = (devices ?? []).length - (here ? 1 : 0)
  const disabled =
    support === 'unsupported' || support === 'blocked' || !config?.publicKey || here === null
  const detail =
    support === 'unsupported'
      ? 'This browser cannot receive push.'
      : support === 'blocked'
        ? 'Notifications are blocked for this site in the browser settings.'
        : needsInstallForPush()
          ? 'On iPhone and iPad, add Dispatchlet to the home screen first, then turn this on from there.'
          : (note ??
            (others > 0
              ? `${others} other ${others === 1 ? 'device gets' : 'devices get'} push.`
              : 'Also arrives when the app is closed.'))
  return (
    <li data-checked={Boolean(here)}>
      <label>
        <input
          type="checkbox"
          checked={Boolean(here)}
          disabled={disabled}
          onChange={async (e) => {
            setNote(null)
            try {
              if (e.target.checked) {
                const json = await subscribeToPush(config!.publicKey!)
                if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth)
                  throw new Error('The browser gave no subscription.')
                await subscribe({
                  endpoint: json.endpoint,
                  keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
                  userAgent: navigator.userAgent.slice(0, 200),
                })
                setHere(true)
                setNote('On. Send a test to check, or the next run that needs you will.')
              } else {
                const endpoint = await unsubscribeFromPush()
                if (endpoint) await unsubscribe({ endpoint })
                setHere(false)
                setNote('Off on this device.')
              }
            } catch (error) {
              setNote(message(error, 'That did not work.'))
              setSupport(pushState())
            }
          }}
        />
        <span>Push on this device</span>
        <span className="app-muted">{detail}</span>
      </label>
      {here ? (
        <button
          type="button"
          className="app-link app-choice-action"
          onClick={() =>
            sendTest()
              .then(() => setNote('Sent. It should show in a moment.'))
              .catch(() => setNote('Not sent.'))
          }
        >
          Send a test
        </button>
      ) : null}
    </li>
  )
}

/** The person's own Anthropic key. With one, runs are not counted; without, the free allowance applies. */
function AnthropicKey({
  ownKey,
  invalid,
  plan,
  runsLeft,
  dryRunsLeft,
}: {
  ownKey: boolean
  invalid: boolean
  plan: boolean
  runsLeft: number | null
  dryRunsLeft: number | null
}) {
  const id = useId()
  const setKey = useAction(api.users.setAnthropicKey)
  const [value, setValue] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const [error, setError] = useState<string | null>(null)
  const submit = (key: string) => {
    setState('saving')
    setError(null)
    setKey({ key })
      .then(() => {
        setState('saved')
        setValue('')
      })
      .catch((reason: unknown) => {
        setState('failed')
        setError(message(reason, 'Not saved.'))
      })
  }
  return (
    <section className="app-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Anthropic key</h2>
      {ownKey ? (
        <p>
          Runs use your own Anthropic key, so they are not counted.
          {invalid
            ? ' Anthropic rejected it on the last run, so runs are paused until you replace it.'
            : ''}
        </p>
      ) : (
        <p>
          You have {runsLeft} {plan ? '' : 'free '}
          {runsLeft === 1 ? 'run' : 'runs'} and {dryRunsLeft} dry{' '}
          {dryRunsLeft === 1 ? 'run' : 'runs'} left on Dispatchlet’s key
          {plan ? ' this month' : ''}. Add your own key from{' '}
          <a href="https://platform.claude.com/" target="_blank" rel="noreferrer">
            platform.claude.com
          </a>{' '}
          and runs are not counted; you pay Anthropic for what they use, about $0.07 a run.
        </p>
      )}
      <div className="app-field">
        <input
          id={id}
          className="app-select app-key"
          type="password"
          autoComplete="off"
          placeholder={ownKey ? 'Replace the key' : 'sk-ant-…'}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Anthropic API key"
        />
        <button
          type="button"
          className="app-gate-secondary"
          disabled={state === 'saving' || !value.trim()}
          onClick={() => submit(value)}
        >
          <BusyLabel busy={state === 'saving'} idle="Save key" working="Saving" />
        </button>
        {ownKey ? (
          <button
            type="button"
            className="app-gate-secondary"
            disabled={state === 'saving'}
            onClick={() => submit('')}
          >
            Remove key
          </button>
        ) : null}
        <span className="app-muted" role="status">
          {state === 'saved' ? (ownKey ? 'Saved. It is stored encrypted.' : 'Key removed.') : ''}
        </span>
      </div>
      {error ? (
        <p className="app-connection-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}

/** Runs are scheduled in this time zone. Saved as soon as it changes. */
function TimezoneSetting({ value }: { value: string | null }) {
  const id = useId()
  const save = useMutation(api.users.setTimezone)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone')
    return value && !all.includes(value) ? [value, ...all] : all
  }, [value])
  return (
    <section className="app-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Time zone</h2>
      <label htmlFor={id} className="app-muted app-label">
        Runs happen at the time you pick, in this time zone.
      </label>
      <div className="app-field">
        <select
          id={id}
          className="app-select"
          value={value ?? ''}
          onChange={(event) => {
            setState('saving')
            save({ timezone: event.target.value })
              .then(() => setState('saved'))
              .catch(() => setState('failed'))
          }}
        >
          {value ? null : <option value="">Choose a time zone</option>}
          {zones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replaceAll('_', ' ')}
            </option>
          ))}
        </select>
        <span className="app-muted" role="status">
          {state === 'saving'
            ? 'Saving'
            : state === 'saved'
              ? 'Saved'
              : state === 'failed'
                ? 'Not saved. Try again.'
                : ''}
        </span>
      </div>
    </section>
  )
}

const THEMES: [ThemePreference, string, string][] = [
  ['system', 'Match this device', 'Light or dark, following your system setting.'],
  ['light', 'Light', ''],
  ['dark', 'Dark', ''],
]

/** Light, dark or the device's choice. Saved in this browser only, like on the home page. */
function Appearance() {
  const preference = useSyncExternalStore(subscribeTheme, getPreference, () => null)
  return (
    <section className="app-section" aria-labelledby="appearance-title">
      <h2 id="appearance-title">Appearance</h2>
      <ul className="app-choices">
        {THEMES.map(([value, title, detail]) => (
          <li key={value} data-checked={preference === value}>
            <label>
              <input
                type="radio"
                name="appearance"
                checked={preference === value}
                disabled={preference === null}
                onChange={() => setTheme(value)}
              />
              <span>{title}</span>
              {detail ? <span className="app-muted">{detail}</span> : null}
            </label>
          </li>
        ))}
      </ul>
      <p className="app-muted">Saved in this browser.</p>
    </section>
  )
}

/** Deletes the account once confirmed in a modal. */
function DeleteAccount() {
  const remove = useAction(api.users.deleteAccount)
  const { signOut } = useAuthActions()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <section className="app-section is-danger" aria-labelledby="delete-title">
      <h2 id="delete-title">Delete account</h2>
      <p>
        Deletes your Dispatchlet account and everything it holds, and removes Dispatchlet’s access
        to your Buffer account. Posts already in Buffer stay there.
      </p>
      <button type="button" className="app-gate-danger-outline" onClick={() => setConfirming(true)}>
        Delete account
      </button>
      {confirming ? (
        <ConfirmDialog
          title="Delete your account?"
          confirmLabel="Delete my account"
          workingLabel="Deleting"
          danger
          busy={pending}
          error={error}
          onCancel={() => {
            setConfirming(false)
            setError(null)
          }}
          onConfirm={() => {
            setPending(true)
            setError(null)
            remove()
              .then(() => signOut().catch(() => {}))
              .then(() => window.location.replace('/app?deleted'))
              .catch((reason: unknown) => {
                setPending(false)
                setError(message(reason, 'Your account was not deleted. Try again.'))
              })
          }}
        >
          <p>
            This can’t be undone. Your automations, runs and settings are deleted for good. Posts
            already in Buffer stay there.
          </p>
        </ConfirmDialog>
      ) : null}
    </section>
  )
}
