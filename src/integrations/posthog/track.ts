import type { PostHog } from 'posthog-js/dist/module.slim'
import { sanitizeAnalyticsProperties } from './privacy'
import { initializeErrorReporting, reportToSentry } from '../sentry/errors'

type Identity = { id: string; internal: boolean; plan: boolean }
type Event = { name: string; properties?: Record<string, unknown> } | { identity: Identity | null }
let identity: Identity | null = null
const pending: Event[] = []
let client: PostHog | undefined
let initializing: Promise<void> | undefined

/** Analytics stays outside the rendering path; early funnel events wait for the SDK. */
export function initializeAnalytics(): Promise<void> {
  if (typeof window === 'undefined' || !import.meta.env.VITE_POSTHOG_KEY) return Promise.resolve()
  initializing ??= import('posthog-js/dist/module.slim')
    .then(({ default: posthog }) => {
      posthog.init(import.meta.env.VITE_POSTHOG_KEY, {
        // The Dispatchlet project lives in PostHog's EU cloud; the US host silently drops its events.
        api_host: import.meta.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com',
        person_profiles: 'identified_only',
        // No cookie or local storage, so the privacy policy can promise nothing is kept on the device.
        persistence: 'memory',
        // A refresh must not merge a new anonymous ID into the account on every visit.
        reuseAnonymousId: true,
        capture_pageview: false,
        before_send: (event) =>
          event ? { ...event, properties: sanitizeAnalyticsProperties(event.properties) } : null,
        autocapture: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        disable_external_dependency_loading: true,
        respect_dnt: true,
        defaults: '2025-11-30',
      })
      client = posthog
      for (const event of pending.splice(0)) send(event)
    })
    .catch(() => {
      // A blocked analytics download must never interrupt signup or the walkthrough.
      pending.length = 0
      initializing = undefined
    })
  return initializing
}

/**
 * Reports an error to Sentry (errors live there; PostHog is analytics only): the message, stack
 * and page, never form contents. Errors before the SDK has loaded are held.
 */
export function reportError(error: unknown) {
  reportToSentry(error)
}

/** Uncaught errors and rejected promises anywhere on the page go to error tracking. */
let watching = false

export function watchErrors() {
  if (typeof window === 'undefined' || watching) return
  watching = true
  void initializeErrorReporting()
  window.addEventListener('error', (event) => reportError(event.error ?? event.message))
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason))
}

function disabled() {
  return (
    typeof window === 'undefined' ||
    !import.meta.env.VITE_POSTHOG_KEY ||
    (typeof navigator !== 'undefined' && navigator.doNotTrack === '1')
  )
}

let identified: string | null = null
function send(event: Event) {
  try {
    if (!client) return
    if ('identity' in event) {
      const next = event.identity
      if (identified && identified !== next?.id) client.reset()
      identified = next?.id ?? null
      client.register({ is_internal: next?.internal ?? false, plan: next?.plan ?? false })
      if (next) client.identify(next.id)
    } else client.capture(event.name, event.properties)
  } catch {
    // Analytics must never interrupt the action being measured.
  }
}

function enqueue(event: Event) {
  if (client) send(event)
  else if (pending.length < 100) pending.push(event)
}

/** Set only an opaque account ID and coarse traits; never names or email addresses. */
export function setAnalyticsIdentity(next: Identity | null) {
  if (disabled()) return
  if (
    identity?.id === next?.id &&
    identity?.internal === next?.internal &&
    identity?.plan === next?.plan
  )
    return
  identity = next
  enqueue({ identity: next })
}

export function track(name: string, properties?: Record<string, unknown>) {
  if (disabled()) return
  enqueue({
    name,
    properties: {
      ...properties,
      analytics_version: 2,
      environment: import.meta.env.PROD ? 'production' : 'dev',
      is_internal: identity?.internal ?? false,
      plan: identity?.plan ?? false,
    },
  })
}
