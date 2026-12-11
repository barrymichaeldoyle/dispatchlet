import { track } from '../integrations/posthog/track'
import { useParams } from '@tanstack/react-router'
import { useMutation } from 'convex/react'
import { useQuery } from 'convex-helpers/react/cache'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { errorText } from '../lib/format'
import { BusyLabel } from './busy-label'
import { NavIcon } from './nav-icons'
import { useDialogExit } from '../lib/use-dialog-exit'

type Category = 'bug' | 'idea' | 'general'

export type FeedbackPrefill = {
  category?: Category
  message?: string
  /** Set when the assistant prepared the request; the reply is offered as optional context. */
  assistant?: {
    automationId: Id<'automations'>
    automationName: string
    turnId: Id<'automationChatTurns'>
  }
}

const MAX_CHARACTERS = 2_000
const FeedbackContext = createContext<((prefill?: FeedbackPrefill) => void) | null>(null)

/** Opens the feedback form from anywhere in the app, optionally prefilled. */
export function useFeedback() {
  const open = useContext(FeedbackContext)
  if (!open) throw new Error('useFeedback needs a FeedbackProvider')
  return open
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  // Each opening is a fresh form; the key resets its state and request ID.
  // The answer email links to ?feedback=1, which opens the form with the person's answers.
  const [form, setForm] = useState<{ key: number; prefill: FeedbackPrefill } | null>(() =>
    new URLSearchParams(window.location.search).has('feedback') ? { key: 0, prefill: {} } : null,
  )
  const returnFocus = useRef<HTMLElement | null>(null)
  const open = useCallback((prefill: FeedbackPrefill = {}) => {
    track('feedback_opened', { source: prefill.assistant ? 'assistant' : 'app' })
    returnFocus.current = document.activeElement as HTMLElement | null
    setForm((current) => ({ key: (current?.key ?? 0) + 1, prefill }))
  }, [])
  const close = useCallback(() => {
    setForm(null)
    requestAnimationFrame(() => returnFocus.current?.focus())
  }, [])
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('feedback')) return
    url.searchParams.delete('feedback')
    window.history.replaceState(window.history.state, '', url)
  }, [])
  return (
    <FeedbackContext.Provider value={open}>
      {children}
      {form ? <FeedbackDialog key={form.key} prefill={form.prefill} onClose={close} /> : null}
    </FeedbackContext.Provider>
  )
}

/**
 * The side bar's invitation to write in: more than a link, so it is noticed, and it carries a
 * count when Barry has answered something the person sent.
 */
export function FeedbackInvite() {
  const open = useFeedback()
  const prompts = useQuery(api.feedback.prompts)
  const unread = prompts?.unread ?? 0
  return (
    <button
      type="button"
      className="app-feedback-invite"
      data-unread={unread > 0 || undefined}
      onClick={() => open()}
    >
      <span className="app-feedback-invite-head">
        <NavIcon kind="feedback" />
        <span className="app-feedback-invite-title">
          {unread ? 'Barry replied' : 'Shape Dispatchlet'}
        </span>
        {unread ? (
          <span className="app-feedback-invite-count tabular">
            {unread}
            <span className="visually-hidden"> new {unread === 1 ? 'reply' : 'replies'}</span>
          </span>
        ) : null}
      </span>
      <span className="app-feedback-invite-text">
        {unread ? 'See what happened to your feedback' : 'Shipped ideas can earn runs'}
      </span>
    </button>
  )
}

/** Asked once on home, after the first post reaches Buffer. */
export function FeedbackAsk() {
  const open = useFeedback()
  const prompts = useQuery(api.feedback.prompts)
  const dismiss = useMutation(api.feedback.dismissAsk)
  if (!prompts?.ask) return null
  return (
    <section className="app-feedback-ask" aria-labelledby="feedback-ask">
      <div>
        <h2 id="feedback-ask">Your first post is out. How did it go?</h2>
        <p className="app-muted">
          A line about what worked or what got in the way helps me decide what to build next.{' '}
          <span className="app-copy-next">Ideas that ship can earn you free runs.</span>
        </p>
      </div>
      <div className="app-gate-actions">
        <button type="button" className="app-gate-secondary" onClick={() => void dismiss()}>
          Not now
        </button>
        <button type="button" className="app-gate-primary" onClick={() => open()}>
          Tell me
        </button>
      </div>
    </section>
  )
}

const STATUS_LABELS: Record<string, string> = {
  new: 'Received',
  reviewing: 'Looking into it',
  planned: 'Planned',
  done: 'Shipped',
  declined: 'Not planned',
}

/** What the person sent before, with Barry's answers. Opening the form marks them seen. */
function YourFeedback() {
  const items = useQuery(api.feedback.mine)
  const markSeen = useMutation(api.feedback.markSeen)
  const headingId = useId()
  // Which answers were new when the form opened: they stay marked after they are seen.
  const [fresh, setFresh] = useState<Set<string> | null>(null)
  if (items && !fresh) setFresh(new Set(items.filter((i) => i.unread).map((i) => i.id)))
  const anyFresh = Boolean(fresh?.size)
  useEffect(() => {
    if (anyFresh) void markSeen()
  }, [anyFresh, markSeen])
  if (!items?.length) return null
  return (
    <section className="app-feedback-history" aria-labelledby={headingId}>
      <h3 id={headingId}>Your feedback</h3>
      <ol>
        {items.map((item) => (
          <li key={item.id} data-status={item.status} data-fresh={fresh?.has(item.id) || undefined}>
            <p className="app-feedback-history-meta">
              {fresh?.has(item.id) ? <span className="app-feedback-new">New</span> : null}
              <span className="app-feedback-status">
                {item.status === 'done' && item.category === 'bug'
                  ? 'Fixed'
                  : STATUS_LABELS[item.status]}
              </span>
              <span className="app-muted">
                {new Date(item.createdAt).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                })}
              </span>
            </p>
            <p className="app-feedback-history-message">{item.message}</p>
            {item.reply ? (
              <p className="app-feedback-reply">
                <strong>Barry:</strong> {item.reply}
              </p>
            ) : null}
            {item.giftRuns ? (
              <p className="app-feedback-gift">
                +{item.giftRuns} free {item.giftRuns === 1 ? 'run' : 'runs'} as thanks
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  )
}

const newRequestId = () => crypto.randomUUID()

function FeedbackDialog({ prefill, onClose }: { prefill: FeedbackPrefill; onClose: () => void }) {
  const submit = useMutation(api.feedback.submit)
  // Context the current page could offer: its automation and run, never attached by default.
  const params = useParams({ strict: false }) as { id?: Id<'automations'>; runId?: Id<'runs'> }
  const automationId = prefill.assistant?.automationId ?? params.id
  const page = useQuery(api.automations.get, automationId ? { id: automationId } : 'skip')
  const automationName = prefill.assistant?.automationName ?? page?.name ?? null
  const runId = prefill.assistant ? undefined : params.runId
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const messageId = useId()
  const countId = useId()
  const [closing, exit] = useDialogExit()
  const close = () => exit(onClose)
  const [category, setCategory] = useState<Category>(prefill.category ?? 'general')
  const [message, setMessage] = useState(prefill.message ?? '')
  const [includeAutomation, setIncludeAutomation] = useState(Boolean(prefill.assistant))
  const [includeRun, setIncludeRun] = useState(false)
  const [state, setState] = useState<'editing' | 'sending' | 'sent'>('editing')
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<{ id: string; duplicate: boolean } | null>(null)
  // A retry of the same words keeps its request ID, so an uncertain send is never stored twice.
  const attempt = useRef<{ requestId: string; text: string } | null>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    // showModal focuses the first control (the first kind); the message is what to start on.
    element.querySelector('textarea')?.focus()
    return () => element.close()
  }, [])

  const text = message.trim()
  const send = async () => {
    if (state !== 'editing' || !text || text.length > MAX_CHARACTERS) return
    if (attempt.current?.text !== text) attempt.current = { requestId: newRequestId(), text }
    setState('sending')
    setError(null)
    try {
      const withAutomation = includeAutomation && automationId && automationName
      const result = await submit({
        requestId: attempt.current.requestId,
        category,
        message: text,
        source: prefill.assistant ? 'assistant' : 'app',
        automationId: withAutomation ? automationId : undefined,
        chatTurnId: withAutomation && prefill.assistant ? prefill.assistant.turnId : undefined,
        runId: withAutomation && includeRun && runId ? runId : undefined,
      })
      setReceipt({ id: result.id, duplicate: result.duplicate })
      setState('sent')
    } catch (reason) {
      setState('editing')
      setError(errorText(reason, 'Your feedback was not sent. Please try again.'))
    }
  }

  return (
    <dialog
      ref={dialog}
      className="app-leave-dialog app-feedback-dialog"
      data-closing={closing || undefined}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (state !== 'sending') close()
      }}
    >
      {state === 'sent' && receipt ? (
        <>
          <h2 id={titleId}>Thank you</h2>
          <p role="status">
            {receipt.duplicate
              ? 'We already had this from you, so nothing new was sent.'
              : 'Your feedback is saved. I read every message, and answers show up here and by email.'}{' '}
            Reference <span className="tabular">{receipt.id.slice(-8)}</span>.
          </p>
          <div className="app-gate-actions">
            <button type="button" className="app-gate-primary" autoFocus onClick={close}>
              Close
            </button>
          </div>
        </>
      ) : (
        <form
          className="app-form"
          onSubmit={(event) => {
            event.preventDefault()
            void send()
          }}
        >
          <h2 id={titleId}>{prefill.assistant ? 'Request this feature' : 'Send feedback'}</h2>
          <fieldset className="app-feedback-kind">
            <legend>What is it about?</legend>
            <div className="app-segments">
              {(
                [
                  ['bug', 'Something is wrong'],
                  ['idea', 'A feature idea'],
                  ['general', 'Something else'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="app-radio" data-checked={category === value}>
                  <input
                    type="radio"
                    name="feedback-category"
                    checked={category === value}
                    onChange={() => setCategory(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor={messageId}>
            <span>{prefill.assistant ? 'Edit the request before sending' : 'Your message'}</span>
          </label>
          <textarea
            id={messageId}
            rows={6}
            value={message}
            maxLength={MAX_CHARACTERS}
            readOnly={state === 'sending'}
            aria-describedby={countId}
            autoFocus
            onChange={(event) => setMessage(event.target.value)}
          />
          {/* The count only once it matters: the last fifth of the room. */}
          <span
            id={countId}
            className="app-muted app-feedback-count tabular"
            hidden={message.length < MAX_CHARACTERS * 0.8}
          >
            {message.length.toLocaleString('en-GB')} / {MAX_CHARACTERS.toLocaleString('en-GB')}
          </span>
          {automationId && automationName ? (
            <fieldset>
              <legend>Context</legend>
              <label className="app-radio">
                <input
                  type="checkbox"
                  checked={includeAutomation}
                  onChange={(event) => setIncludeAutomation(event.target.checked)}
                />{' '}
                Include a reference to the automation “{automationName}”
                {prefill.assistant ? ' and the assistant reply this came from' : ''}
              </label>
              {runId && includeAutomation ? (
                <label className="app-radio">
                  <input
                    type="checkbox"
                    checked={includeRun}
                    onChange={(event) => setIncludeRun(event.target.checked)}
                  />{' '}
                  Include a reference to this run
                </label>
              ) : null}
              <p className="app-muted">
                Only your message, the automation name and these references are stored. Your
                conversation, keys and post text are not attached.
              </p>
            </fieldset>
          ) : null}
          {error ? (
            <p className="app-connection-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="app-gate-actions">
            <button
              type="button"
              className="app-gate-secondary"
              disabled={state === 'sending'}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="app-gate-primary"
              disabled={state === 'sending' || !text}
              aria-busy={state === 'sending'}
            >
              <BusyLabel busy={state === 'sending'} idle="Send" working="Sending" />
            </button>
          </div>
        </form>
      )}
      {state === 'editing' && !prefill.assistant ? <YourFeedback /> : null}
    </dialog>
  )
}
