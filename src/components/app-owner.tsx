import { useMutation } from 'convex/react'
import { useQuery } from 'convex-helpers/react/cache'
import type { FunctionReturnType } from 'convex/server'
import { useId, useState } from 'react'
import { api } from '../../convex/_generated/api'
import { BusyLabel } from './busy-label'
import { PageSkeleton } from './page-skeleton'

/**
 * The owner page (/app/owner): feedback to answer, how invites are going, and the totals across
 * every account. Only the owner gets data from it; anyone else sees that it is not for them.
 */
type Status = 'new' | 'reviewing' | 'planned' | 'done' | 'declined'
const STATUSES: [Status, string][] = [
  ['new', 'New'],
  ['reviewing', 'Reviewing'],
  ['planned', 'Planned'],
  ['done', 'Done'],
  ['declined', 'Declined'],
]
const STATUS_LABEL = Object.fromEntries(STATUSES) as Record<Status, string>
const CATEGORY: Record<string, string> = {
  bug: 'Something is wrong',
  idea: 'Feature idea',
  general: 'Something else',
}
const number = (n: number) => n.toLocaleString('en-US')
const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function OwnerPage() {
  const inbox = useQuery(api.owner.feedback, { status: 'new' })
  const invites = useQuery(api.owner.referrals)
  if (inbox === undefined) return <PageSkeleton figures={false} />
  if (inbox === null)
    return (
      <>
        <h1>Not found</h1>
        <p className="app-muted">This page is only for the person who runs Dispatchlet.</p>
      </>
    )
  return (
    <div className="owner">
      <h1>Owner</h1>
      <p className="app-muted owner-lede">
        Only you see this page.{' '}
        <span className="app-copy-next">Settings shows you what everyone else sees.</span>
      </p>

      <FeedbackInbox counts={inbox.counts} />

      <section className="app-section" aria-labelledby="owner-invites">
        <h2 id="owner-invites">Invites</h2>
        {invites === undefined ? (
          <p className="app-muted" role="status">
            Loading invites…
          </p>
        ) : invites?.length ? (
          <table className="app-table owner-invites">
            <thead>
              <tr>
                <th>Joined</th>
                <th>Who</th>
                <th>Status</th>
                <th>Reward</th>
              </tr>
            </thead>
            <tbody>
              {invites.map((r) => (
                <tr key={r.id}>
                  <td className="tabular">{day(r.createdAt)}</td>
                  <td>
                    {r.referrer ?? 'Someone'} invited {r.friend ?? 'someone'}
                    {r.interval ? <span className="app-muted"> · {r.interval}ly</span> : null}
                  </td>
                  <td>
                    {r.status}
                    {r.note ? <span className="app-muted"> · {r.note}</span> : null}
                  </td>
                  <td>
                    {r.months
                      ? `${r.months} month${r.months === 1 ? '' : 's'}${r.reward ? `, ${REWARD[r.reward]}` : ''}`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="app-muted">No invites yet.</p>
        )}
      </section>

      <OwnerTotals />
    </div>
  )
}

function FeedbackInbox({ counts }: { counts: Record<Status, number> }) {
  const [filter, setFilter] = useState<Status | 'all'>('new')
  const inbox = useQuery(api.owner.feedback, filter === 'all' ? {} : { status: filter })
  const all = Object.values(counts).reduce((a, b) => a + b, 0)
  return (
    <section className="app-section" aria-labelledby="owner-feedback">
      <h2 id="owner-feedback">Feedback</h2>
      <div className="app-tabs is-small owner-filter" role="group" aria-label="Show">
        {[['new', 'New'] as const, ...STATUSES.slice(1), ['all', 'All'] as const].map(
          ([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}{' '}
              <span className="tabular owner-count">{key === 'all' ? all : counts[key]}</span>
            </button>
          ),
        )}
      </div>
      {inbox === undefined ? (
        <p className="app-muted" role="status">
          Loading feedback…
        </p>
      ) : inbox?.items.length ? (
        <ul className="owner-feedback">
          {inbox.items.map((item) => (
            <FeedbackItem key={item.id} item={item} maxGiftRuns={inbox.maxGiftRuns} />
          ))}
        </ul>
      ) : (
        <p className="app-muted">Nothing here.</p>
      )}
    </section>
  )
}

const REWARD: Record<string, string> = {
  subscription: 'renewal moved',
  runs: 'runs and cards',
  owner: 'by hand',
}

type Item = NonNullable<FunctionReturnType<typeof api.owner.feedback>>['items'][number]

function FeedbackItem({ item, maxGiftRuns }: { item: Item; maxGiftRuns: number }) {
  const id = useId()
  const answer = useMutation(api.owner.answer)
  const triage = useMutation(api.owner.triage)
  const [status, setStatus] = useState<Status>(item.status === 'new' ? 'reviewing' : item.status)
  const [reply, setReply] = useState(item.reply ?? '')
  const [gift, setGift] = useState(String(item.giftRuns || ''))
  const [email, setEmail] = useState(true)
  const [note, setNote] = useState(item.note ?? '')
  const [busy, setBusy] = useState<'answer' | 'triage' | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const run = async (kind: 'answer' | 'triage') => {
    setBusy(kind)
    setResult(null)
    try {
      if (kind === 'answer') {
        const giftRuns = gift.trim() ? Number(gift) : undefined
        const r = await answer({
          id: item.id,
          status,
          reply: reply.trim() || undefined,
          giftRuns,
          email,
        })
        setResult(r.emailed ? 'Answered and emailed.' : 'Answered, without an email.')
      } else {
        await triage({ id: item.id, status, note })
        setResult('Saved. They were not told.')
      }
    } catch (error) {
      setResult(error instanceof Error ? error.message : 'That did not save.')
    } finally {
      setBusy(null)
    }
  }
  return (
    <li className="owner-item" data-status={item.status}>
      <p className="owner-item-meta">
        <span className="owner-status">{STATUS_LABEL[item.status]}</span>
        <span>{CATEGORY[item.category] ?? item.category}</span>
        <span className="app-muted">
          {item.name ?? 'No name'}
          {item.email ? ` · ${item.email}` : ''} · {day(item.createdAt)}
          {item.automationName ? ` · ${item.automationName}` : ''}
          {item.source === 'assistant' ? ' · from the assistant' : ''}
        </span>
      </p>
      <p className="owner-item-message">{item.message}</p>
      {item.reply ? (
        <p className="owner-item-reply">
          <span className="app-muted">
            Your answer{item.giftRuns ? `, ${item.giftRuns} runs` : ''}:
          </span>{' '}
          {item.reply}
        </p>
      ) : null}
      {item.note ? <p className="owner-item-note">Note: {item.note}</p> : null}
      <details className="owner-answer">
        <summary>{item.reply ? 'Answer again' : 'Answer'}</summary>
        <form
          className="app-form"
          onSubmit={(event) => {
            event.preventDefault()
            void run('answer')
          }}
        >
          <div className="owner-answer-row">
            <label>
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                {STATUSES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Thanks runs (0–{maxGiftRuns})</span>
              <input
                type="number"
                min={0}
                max={maxGiftRuns}
                inputMode="numeric"
                value={gift}
                onChange={(e) => setGift(e.target.value)}
              />
            </label>
          </div>
          <label htmlFor={`${id}-reply`}>
            <span>Reply, shown in their app</span>
          </label>
          <textarea
            id={`${id}-reply`}
            rows={3}
            value={reply}
            maxLength={2_000}
            onChange={(e) => setReply(e.target.value)}
          />
          <label className="app-radio">
            <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />
            Email them the answer
          </label>
          <label htmlFor={`${id}-note`}>
            <span>Private note, never shown to them</span>
          </label>
          <textarea
            id={`${id}-note`}
            rows={2}
            value={note}
            maxLength={2_000}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="app-gate-actions">
            <button
              type="button"
              className="app-gate-secondary"
              disabled={busy !== null}
              onClick={() => void run('triage')}
            >
              <BusyLabel busy={busy === 'triage'} idle="Save status and note" working="Saving" />
            </button>
            <button type="submit" className="app-gate-primary" disabled={busy !== null}>
              <BusyLabel busy={busy === 'answer'} idle="Send answer" working="Sending" />
            </button>
          </div>
          {result ? (
            <p className="app-muted" role="status">
              {result}
            </p>
          ) : null}
        </form>
      </details>
    </li>
  )
}

const WINDOW_NAMES: Record<string, string> = {
  '15min': '15 minutes',
  '1day': 'day',
  '30days': '30 days',
}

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
 * An operations figure for the owner.
 */
function BufferBudget() {
  const connection = useQuery(api.buffer.myConnection)
  const budget = connection?.budget
  if (!budget?.length) return null
  return (
    <>
      <h3 className="app-subhead">Buffer API calls left</h3>
      <div className="owner-budgets">
        {budget.map((w) => (
          <BudgetGauge key={w.name} window={w} />
        ))}
      </div>
      <p className="app-muted">Shared across every account connected to Dispatchlet.</p>
    </>
  )
}

function BudgetGauge({
  window: w,
}: {
  window: { name: string; remaining: number; limit: number; resetAt: number }
}) {
  const remaining = Math.max(w.remaining, 0)
  const fraction = w.limit > 0 ? Math.min(remaining / w.limit, 1) : 0
  const percent = Math.round(fraction * 100)
  const label =
    w.name === '1day'
      ? 'Daily allowance'
      : w.name === '30days'
        ? '30-day allowance'
        : `Per ${WINDOW_NAMES[w.name] ?? w.name}`
  return (
    <div className="owner-budget" data-low={fraction <= 0.1}>
      <div
        className="owner-budget-ring"
        role="meter"
        aria-label={`${label}, calls remaining`}
        aria-valuemin={0}
        aria-valuemax={Math.max(w.limit, 1)}
        aria-valuenow={Math.min(remaining, Math.max(w.limit, 1))}
        aria-valuetext={`${number(remaining)} of ${number(w.limit)} calls left`}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="owner-budget-track" cx="50" cy="50" r="43" />
          <circle
            className="owner-budget-fill"
            cx="50"
            cy="50"
            r="43"
            pathLength="100"
            strokeDasharray={`${fraction * 100} 100`}
          />
        </svg>
        <span aria-hidden="true">
          <strong className="tabular">{percent}%</strong>
          <span>left</span>
        </span>
      </div>
      <div>
        <h4>{label}</h4>
        <p>
          <strong className="tabular">{number(remaining)}</strong> calls left
        </p>
        <p className="app-muted">of {number(w.limit)}</p>
        <p className="app-muted owner-budget-reset">
          Resets{' '}
          <time dateTime={new Date(w.resetAt).toISOString()}>
            {new Date(w.resetAt).toLocaleString('en-GB', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
        </p>
      </div>
    </div>
  )
}

function OwnerTotals() {
  const t = useQuery(api.users.ownerTotals)
  if (t === undefined)
    return (
      <p className="app-muted" role="status">
        Loading account totals…
      </p>
    )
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
      <p className="app-muted">What pricing will be worked out from.</p>
    </section>
  )
}
