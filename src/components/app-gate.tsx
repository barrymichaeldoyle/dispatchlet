import { ConvexQueryCacheProvider, useQuery as useCachedQuery } from 'convex-helpers/react/cache'
import { ConvexAuthProvider, useAuthActions } from '@convex-dev/auth/react'
import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { ConvexReactClient, useConvexAuth, useMutation, useQuery } from 'convex/react'
import { forgetReferral, pendingReferral } from '../lib/referral'
import { useEffect, useRef, useState } from 'react'
import { api } from '../../convex/_generated/api'
import { ConnectionBanner, SignOut } from './app-pages'
import { BufferMark, ChannelMark } from './brand-icons'
import { Avatar, NavIcon } from './nav-icons'
import { Wordmark } from './wordmark'
import { channelProblem, serviceName } from '../lib/format'
import { registerServiceWorker } from '../lib/service-worker'
import { BusyLabel } from './busy-label'
import { setLeaving, useLeaving } from '../lib/leaving'
import { FeedbackInvite, FeedbackProvider } from './feedback'
import { ConnectionStatus } from './connection-status'
import { AppAnalytics } from './app-analytics'
import { setAnalyticsIdentity, track } from '../integrations/posthog/track'
import { AppLoading } from './app-loading'
import { SidebarIdentity } from './sidebar-identity'
import { SidebarScroll } from './sidebar-scroll'
import { SigningInLoader } from './signing-in'

const CONVEX_URL = import.meta.env.VITE_CONVEX_URL as string | undefined
const convex = CONVEX_URL ? new ConvexReactClient(CONVEX_URL) : null

export function AppGate() {
  useEffect(() => registerServiceWorker(), [])
  if (!convex) return <Screen title="Sign-in is not set up here" />
  return (
    <ConvexAuthProvider client={convex}>
      <Gate />
    </ConvexAuthProvider>
  )
}

/** Where Convex Auth keeps this deployment's session; the name is the library's own. */
const SESSION_KEY = `__convexAuthJWT_${(CONVEX_URL ?? '').replace(/[^a-zA-Z0-9]/g, '')}`

function hasStoredSession() {
  try {
    return window.localStorage.getItem(SESSION_KEY) !== null
  } catch {
    return false
  }
}

/**
 * How the visitor got here. `code` means Buffer has just sent them back, and `signin` means they
 * pressed one of the site's own start links, so they have already asked to sign in.
 */
function readArrival() {
  const params = new URLSearchParams(window.location.search)
  return { returning: params.has('code'), asked: params.has('signin') }
}

function Gate() {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const viewer = useQuery(api.users.viewer, isAuthenticated ? {} : 'skip')
  const [arrival] = useState(readArrival)
  // `signin` is spent on arrival, so coming back from Buffer without signing in, or reloading,
  // shows the sign-in page rather than leaving for Buffer again.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('signin')) return
    url.searchParams.delete('signin')
    window.history.replaceState(window.history.state, '', url)
  }, [])
  // A stored session is being restored, not signed in again. Only an explicit sign-in or
  // return from Buffer gets the sign-in screen; ordinary refreshes use the app skeleton.
  const expected = arrival.returning || hasStoredSession()
  const leaving = useLeaving()
  const signedOut = !isAuthenticated && !isLoading
  useEffect(() => {
    if (signedOut) {
      setLeaving(false)
      setAnalyticsIdentity(null)
    }
  }, [signedOut])
  // The shell and Home need these next; asking now, alongside the viewer, saves round trips
  // one after another. Convex shares each subscription with the components that use it.
  const onHome = typeof window !== 'undefined' && /^\/app\/?$/.test(window.location.pathname)
  useQuery(api.automations.list, isAuthenticated ? {} : 'skip')
  useQuery(api.buffer.myConnection, isAuthenticated ? {} : 'skip')
  useQuery(api.automations.dashboard, isAuthenticated && onHome ? {} : 'skip')
  // A friend's invite, kept from the link they arrived by, is claimed once they are in.
  const claimReferral = useMutation(api.referrals.claim)
  const signedIn = Boolean(isAuthenticated && viewer?.allowed)
  useEffect(() => {
    const code = signedIn ? pendingReferral() : null
    if (!code) return
    claimReferral({ code })
      .then(() => forgetReferral())
      .catch(() => {
        // Tried again on the next visit.
      })
  }, [signedIn, claimReferral])
  if (leaving && !signedOut) return <Screen title="Signing you out" />
  if (isAuthenticated ? viewer === undefined : isLoading && expected)
    return arrival.returning || arrival.asked ? <SigningIn /> : <AppLoading />
  if (!isAuthenticated || !viewer) return <SignIn asked={arrival.asked} />
  if (!viewer.allowed) return <Waitlisted email={viewer.email} />
  return (
    <ConvexQueryCacheProvider
      key={viewer.bufferId ?? viewer.email}
      expiration={300_000}
      maxIdleEntries={60}
    >
      <AppAnalytics
        id={viewer.analyticsId}
        internal={viewer.analyticsInternal}
        plan={viewer.plan}
      />
      <AppShell
        timezone={viewer.timezone}
        name={viewer.name}
        email={viewer.email}
        image={viewer.image}
        owner={viewer.owner}
        hideSidebarEmail={viewer.hideSidebarEmail}
      />
    </ConvexQueryCacheProvider>
  )
}

function Screen({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="app-gate">
      <div className="app-gate-inner">
        <a href="/" className="app-gate-home" aria-label="Dispatchlet home">
          <Wordmark size="md" />
        </a>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  )
}

const ARRIVING = ['Checking with Buffer.', 'Reading your account.', 'Opening Dispatchlet.']
const LEAVING = ['Opening Buffer.']

function SigningIn({ steps = ARRIVING }: { steps?: string[] }) {
  return (
    <Screen title="Signing you in">
      <SigningInLoader steps={steps} />
    </Screen>
  )
}

/**
 * The sign-in page. A visitor who arrived from a start link has already asked to sign in, so they
 * go straight to Buffer and see the signing-in screen on the way. The page itself is for everyone
 * else: someone who opened the app directly, signed out, deleted their account, or came back
 * from Buffer without finishing. While sign-up is closed nobody is sent on without seeing the
 * launch-list note first.
 */
function SignIn({ asked }: { asked: boolean }) {
  const { signIn } = useAuthActions()
  const [pending, setPending] = useState(false)
  const [stopped, setStopped] = useState(false)
  const deleted = new URLSearchParams(window.location.search).has('deleted')
  const open = useQuery(api.users.signupOpen)
  const direct = asked && !deleted && !stopped && open !== false
  const start = () => {
    setPending(true)
    track('sign_in_started')
    void signIn('buffer', { redirectTo: '/app' }).catch(() => {
      track('sign_in_failed')
      setPending(false)
      setStopped(true)
    })
  }
  const started = useRef(false)
  useEffect(() => {
    if (!direct || open === undefined || started.current) return
    started.current = true
    start()
  })
  // Going back from Buffer can restore this page as it was left, still waiting on a redirect.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      setPending(false)
      setStopped(true)
    }
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [])
  // Signed out, /app is a sign-in page, so the tab says so rather than the route's "Home".
  // Put back the route's title on the way out, unless another page has named the tab since.
  useEffect(() => {
    const before = document.title
    const ours = `${deleted ? 'Account deleted' : 'Sign in'} | Dispatchlet`
    document.title = ours
    return () => {
      if (document.title === ours) document.title = before
    }
  }, [deleted])
  if (direct) return <SigningIn steps={LEAVING} />
  return (
    <Screen title={deleted ? 'Your account is deleted' : 'Sign in to Dispatchlet'}>
      {deleted ? (
        <p>
          Everything Dispatchlet held for it is gone, and its access to your Buffer account is
          removed. Signing in again starts a new account.
        </p>
      ) : (
        <p>Use your Buffer account. There is no separate password.</p>
      )}
      <button type="button" className="app-gate-primary" disabled={pending} onClick={start}>
        <BufferMark size={16} />
        <BusyLabel busy={pending} idle="Sign in with Buffer" working="Opening Buffer" />
      </button>
      {deleted ? null : (
        <p className="app-gate-note">
          New accounts get a few product-update emails a year. Turn them off any time in settings or
          from any email.
        </p>
      )}
      {open === false ? (
        <p className="app-gate-note">
          Dispatchlet isn’t open yet. If you sign in before it is, your Buffer email goes on the
          launch list.
        </p>
      ) : null}
    </Screen>
  )
}

function Waitlisted({ email }: { email: string | null }) {
  return (
    <Screen title="You’re on the launch list">
      {email ? (
        <p>
          Thanks for signing in. Dispatchlet isn’t open yet. We’ll email <strong>{email}</strong>{' '}
          when sign-up opens.
        </p>
      ) : (
        <p>
          Thanks for signing in. Dispatchlet isn’t open yet. Buffer didn’t share an email address,
          so add yours on <a href="/">dispatchlet.com</a> to hear when it opens.
        </p>
      )}
      <div className="app-gate-actions">
        <a href="/?demo" className="app-gate-primary">
          Watch the demo
        </a>
        <SignOut />
      </div>
    </Screen>
  )
}

/**
 * The app for allowlisted accounts: a header with the pages, the Buffer connection warning when
 * there is one, then the page. The time zone is filled in from the browser on the first visit.
 */
function AppShell({
  timezone,
  name,
  email,
  image,
  owner,
  hideSidebarEmail,
}: {
  timezone: string | null
  name: string | null
  email: string | null
  image: string | null
  owner: boolean
  hideSidebarEmail: boolean
}) {
  const setTimezone = useMutation(api.users.setTimezone)
  const automations = useCachedQuery(api.automations.list)
  const connection = useCachedQuery(api.buffer.myConnection)
  useEffect(() => {
    if (timezone) return
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (detected) void setTimezone({ timezone: detected }).catch(() => {})
  }, [timezone, setTimezone])
  const channels = connection?.channels ?? []
  const [channelFilter, setChannelFilter] = useState('')
  const filterChannels = channels.length > 6
  const visibleChannels =
    filterChannels && channelFilter.trim()
      ? channels.filter((c) =>
          `${c.name} ${serviceName(c.service)}`
            .toLowerCase()
            .includes(channelFilter.trim().toLowerCase()),
        )
      : channels
  const [automationFilter, setAutomationFilter] = useState('')
  const filterAutomations = (automations?.length ?? 0) > 6
  const visibleAutomations =
    filterAutomations && automationFilter.trim()
      ? automations?.filter((a) =>
          a.name.toLowerCase().includes(automationFilter.trim().toLowerCase()),
        )
      : automations
  const pathname = useLocation({ select: (location) => location.pathname })
  const mainRef = useRef<HTMLElement>(null)
  const firstPath = useRef(pathname)
  // Phones: the side bar opens as a sheet from the Menu button, and closes on navigation,
  // Escape, or a tap outside it. Focus goes into it, and back to the button after.
  // Open on the page it was opened on, so moving to another page closes it by itself.
  const [menuPage, setMenuPage] = useState<string | null>(null)
  const menuOpen = menuPage === pathname
  const menuButton = useRef<HTMLButtonElement>(null)
  const sideRef = useRef<HTMLElement>(null)
  const returnFocus = useRef(false)
  const closeMenu = () => {
    returnFocus.current = true
    setMenuPage(null)
  }
  useEffect(() => {
    if (!menuOpen) {
      // After the page stops being inert, so the button can take focus.
      if (returnFocus.current) menuButton.current?.focus()
      returnFocus.current = false
      return
    }
    sideRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      returnFocus.current = true
      setMenuPage(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])
  // After moving to another page, focus goes to the page, then to its heading once that has
  // rendered (pages show an outline while they load), so keyboard and screen-reader users start
  // at the new content rather than back at the top of the side bar.
  useEffect(() => {
    if (pathname === firstPath.current) return
    firstPath.current = pathname
    const main = mainRef.current
    if (!main) return
    const stale = main.querySelector('h1')
    const settle = () => {
      const heading = main.querySelector<HTMLElement>('h1')
      if (!heading || heading === stale || !heading.isConnected) return false
      // Someone already typing in the new page keeps their place.
      if (document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'))
        return true
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
      return true
    }
    if (!document.activeElement || !main.contains(document.activeElement))
      main.focus({ preventScroll: true })
    if (settle()) return
    const observer = new MutationObserver(() => {
      if (settle()) observer.disconnect()
    })
    observer.observe(main, { childList: true, subtree: true })
    const stop = window.setTimeout(() => observer.disconnect(), 5000)
    return () => {
      observer.disconnect()
      window.clearTimeout(stop)
    }
  }, [pathname])
  return (
    <FeedbackProvider>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <div className="app-frame">
        <aside
          className="app-side"
          id="app-side"
          ref={sideRef}
          data-open={menuOpen}
          aria-label={menuOpen ? 'Menu' : undefined}
        >
          {menuOpen ? (
            <button type="button" className="app-side-close" onClick={closeMenu}>
              Close
              <span className="visually-hidden"> menu</span>
            </button>
          ) : null}
          <Link to="/app" className="app-gate-home" aria-label="Dispatchlet app home">
            <Wordmark size="md" />
          </Link>
          <nav aria-label="App" className="app-side-nav">
            <Link to="/app" activeOptions={{ exact: true }}>
              <NavIcon kind="home" />
              Home
            </Link>
            <Link to="/app/new">
              <NavIcon kind="new" />
              New automation
            </Link>
            <Link to="/app/settings">
              <NavIcon kind="settings" />
              Settings
            </Link>
            {owner ? (
              <Link to="/app/owner">
                <NavIcon kind="owner" />
                Owner
              </Link>
            ) : null}
          </nav>
          <InviteCard />
          <div className="app-side-lists">
            {automations && automations.length ? (
              <div className="app-side-group">
                <p className="app-side-heading" id="side-automations">
                  Automations
                </p>
                {filterAutomations ? (
                  <label className="app-side-search">
                    <span className="visually-hidden">Filter automations</span>
                    <input
                      type="search"
                      placeholder="Filter automations…"
                      value={automationFilter}
                      onChange={(event) => setAutomationFilter(event.target.value)}
                    />
                  </label>
                ) : null}
                <SidebarScroll label="Automations">
                  <ul aria-labelledby="side-automations">
                    {visibleAutomations?.map((a) => (
                      <li key={a._id} data-status={a.status}>
                        <Link to="/app/a/$id" params={{ id: a._id }}>
                          <span className="app-side-name">{a.name}</span>
                          <span className="app-side-state">
                            <span className="app-side-dot" aria-hidden="true" />
                            {a.status === 'failed' && !a.version
                              ? 'no playbook'
                              : (SIDE_STATES[a.status] ?? a.status)}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {visibleAutomations?.length === 0 ? (
                    <p className="app-side-empty" role="status">
                      No matching automations.
                    </p>
                  ) : null}
                </SidebarScroll>
              </div>
            ) : null}
            {channels.length ? (
              <div className="app-side-group">
                <p className="app-side-heading" id="side-channels">
                  Channels
                </p>
                {filterChannels ? (
                  <label className="app-side-search">
                    <span className="visually-hidden">Filter channels</span>
                    <input
                      type="search"
                      placeholder="Filter channels…"
                      value={channelFilter}
                      onChange={(event) => setChannelFilter(event.target.value)}
                    />
                  </label>
                ) : null}
                <SidebarScroll label="Channels">
                  <ul aria-labelledby="side-channels">
                    {visibleChannels.map((c) => (
                      <li
                        key={c.channelId}
                        data-usable={c.usable}
                        title={c.usable ? undefined : channelProblem(c.problem, c.service)}
                      >
                        <span className="app-side-channel">
                          <Avatar src={c.avatar} size={24} badge>
                            <ChannelMark
                              channel={serviceName(c.service)}
                              size={c.avatar ? 9 : 14}
                            />
                          </Avatar>
                          <span className="app-side-channel-text">
                            <span className="app-side-name">{c.name}</span>
                            {c.usable ? null : (
                              <span className="app-side-problem">
                                {CHANNEL_PROBLEMS[c.problem ?? ''] ?? 'needs attention'}
                                <span className="visually-hidden">
                                  {`: ${channelProblem(c.problem, c.service)}`}
                                </span>
                              </span>
                            )}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {visibleChannels.length === 0 ? (
                    <p className="app-side-empty" role="status">
                      No matching channels.
                    </p>
                  ) : null}
                </SidebarScroll>
                <Link to="/app/settings" className="app-side-small">
                  Manage in settings
                </Link>
              </div>
            ) : null}
          </div>
          <FeedbackInvite />
          <div className="app-side-account">
            <SidebarIdentity name={name} email={email} image={image} hideEmail={hideSidebarEmail} />
            <SignOut />
          </div>
        </aside>
        {menuOpen ? (
          <div className="app-side-backdrop" aria-hidden="true" onClick={closeMenu} />
        ) : null}
        <main
          className="app-gate is-app"
          id="main-content"
          tabIndex={-1}
          ref={mainRef}
          inert={menuOpen}
        >
          <div className="app-gate-inner">
            <header className="app-top">
              <Link to="/app" className="app-gate-home" aria-label="Dispatchlet app home">
                <Wordmark size="md" />
              </Link>
              <button
                type="button"
                className="app-menu-button"
                ref={menuButton}
                aria-expanded={menuOpen}
                aria-controls="app-side"
                onClick={() => setMenuPage(pathname)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M4 7h16M4 12h16M4 17h16"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
                Menu
              </button>
            </header>
            <ConnectionStatus />
            <ConnectionBanner />
            <Outlet />
          </div>
        </main>
      </div>
    </FeedbackProvider>
  )
}

const SIDE_STATES: Record<string, string> = {
  generating: 'writing',
  ready: 'off',
  active: 'on',
  paused: 'paused',
  failed: 'failing',
}

/** Why a channel in the side list is greyed out, short enough to sit under its name. */
const CHANNEL_PROBLEMS: Record<string, string> = {
  unsupported: 'can’t post here yet',
  disconnected: 'disconnected in Buffer',
  locked: 'locked in Buffer',
}

/** A wrapped present: pine box, gold ribbon, a lid that lifts on hover and a few sparkles. */
function GiftArt() {
  // Drawn bold enough to read at 34px on a 1x screen: a wide ribbon, a big bow, two sparkles.
  return (
    <svg className="app-gift-art" width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">
      <ellipse className="app-gift-shadow" cx="24" cy="44.5" rx="15" ry="2.2" />
      <g className="app-gift-box">
        <rect x="9" y="23" width="30" height="19" rx="3" fill="var(--gift-box)" />
        <rect x="12" y="25.5" width="3" height="14" rx="1.5" fill="#fff" opacity="0.2" />
        <rect x="20.5" y="23" width="7" height="19" fill="var(--gift-ribbon)" />
      </g>
      <g className="app-gift-lid">
        <path d="M24 16c-4-8.5-13-9.5-13-3.8 0 3.2 5 4.2 13 3.8Z" fill="var(--gift-ribbon)" />
        <path d="M24 16c4-8.5 13-9.5 13-3.8 0 3.2-5 4.2-13 3.8Z" fill="var(--gift-ribbon)" />
        <rect x="6" y="16" width="36" height="8" rx="2.5" fill="var(--gift-lid)" />
        <rect x="20.5" y="16" width="7" height="8" fill="var(--gift-ribbon)" />
        <circle cx="24" cy="15.6" r="3" fill="var(--gift-knot)" />
      </g>
      <path
        className="app-gift-sparkle"
        d="M42 2.5l1.6 3.9 3.9 1.6-3.9 1.6-1.6 3.9-1.6-3.9-3.9-1.6 3.9-1.6Z"
        fill="var(--gift-ribbon)"
      />
      <path
        className="app-gift-sparkle is-second"
        d="M5.5 6l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1Z"
        fill="var(--gift-ribbon)"
      />
    </svg>
  )
}

/** "Give a month, get a month": a present in the side bar, while the referral program is on. */
function InviteCard() {
  const invites = useCachedQuery(api.referrals.mine)
  if (!invites?.enabled) return null
  return (
    <Link to="/app/settings" hash="invite" className="app-gift-card">
      <GiftArt />
      <span className="app-gift-text">
        <span className="app-gift-title">Give a month, get a month</span>
        <span className="app-gift-sub">
          {invites.monthsEarned
            ? `${invites.monthsEarned} free ${invites.monthsEarned === 1 ? 'month' : 'months'} earned`
            : 'Their first month is free'}
        </span>
      </span>
    </Link>
  )
}
