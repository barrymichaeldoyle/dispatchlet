import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn(),
  register: vi.fn(),
}))
vi.mock('posthog-js/dist/module.slim', () => ({ default: sdk }))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubGlobal('window', {})
  vi.stubEnv('VITE_POSTHOG_KEY', 'test-public-token')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('deferred analytics', () => {
  test('preserves early funnel events and initializes once', async () => {
    const { track, initializeAnalytics } = await import('./track')
    track('landing_viewed')
    track('waitlist_submitted', { position: 7 })
    expect(sdk.capture).not.toHaveBeenCalled()
    await Promise.all([initializeAnalytics(), initializeAnalytics()])
    expect(sdk.init).toHaveBeenCalledTimes(1)
    expect(sdk.capture.mock.calls).toEqual([
      ['landing_viewed', expect.objectContaining({ environment: 'dev', is_internal: false })],
      ['waitlist_submitted', expect.objectContaining({ position: 7 })],
    ])
    track('waitlist_confirmed')
    expect(sdk.capture).toHaveBeenLastCalledWith(
      'waitlist_confirmed',
      expect.objectContaining({ environment: 'dev' }),
    )
  })

  test('does not load analytics when unconfigured', async () => {
    vi.stubEnv('VITE_POSTHOG_KEY', '')
    const { track, initializeAnalytics } = await import('./track')
    track('landing_viewed')
    await initializeAnalytics()
    expect(sdk.init).not.toHaveBeenCalled()
    expect(sdk.capture).not.toHaveBeenCalled()
  })

  test('an analytics failure cannot reject into the UI and can be retried', async () => {
    sdk.init.mockImplementationOnce(() => {
      throw new Error('Analytics unavailable')
    })
    const { initializeAnalytics } = await import('./track')
    await expect(initializeAnalytics()).resolves.toBeUndefined()
    await initializeAnalytics()
    expect(sdk.init).toHaveBeenCalledTimes(2)
  })
})

test('identifies the account before events flush and resets when accounts change or sign out', async () => {
  const { setAnalyticsIdentity, track, initializeAnalytics } = await import('./track')
  setAnalyticsIdentity({ id: 'account:first', internal: true, plan: false })
  track('feedback_opened')
  await initializeAnalytics()
  expect(sdk.identify).toHaveBeenCalledWith('account:first')
  expect(sdk.capture).toHaveBeenLastCalledWith(
    'feedback_opened',
    expect.objectContaining({ is_internal: true }),
  )
  setAnalyticsIdentity({ id: 'account:second', internal: false, plan: true })
  expect(sdk.reset).toHaveBeenCalledTimes(1)
  expect(sdk.identify).toHaveBeenLastCalledWith('account:second')
  setAnalyticsIdentity(null)
  expect(sdk.reset).toHaveBeenCalledTimes(2)
})

test('never lets a capture failure break a product action', async () => {
  const { track, initializeAnalytics } = await import('./track')
  await initializeAnalytics()
  sdk.capture.mockImplementationOnce(() => {
    throw new Error('Blocked')
  })
  expect(() => track('feedback_opened')).not.toThrow()
})

test('does not enqueue browser activity or identity when Do Not Track is enabled', async () => {
  vi.stubGlobal('navigator', { doNotTrack: '1' })
  const { track, setAnalyticsIdentity, initializeAnalytics } = await import('./track')
  setAnalyticsIdentity({ id: 'account:private', internal: false, plan: false })
  track('feedback_opened')
  await initializeAnalytics()
  expect(sdk.capture).not.toHaveBeenCalled()
  expect(sdk.identify).not.toHaveBeenCalled()
})
