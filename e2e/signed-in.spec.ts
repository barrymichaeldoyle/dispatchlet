import { gunzipSync } from 'node:zlib'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ConvexHttpClient } from 'convex/browser'
import { makeFunctionReference } from 'convex/server'

/*
 * The signed-in app, end to end against the dev Convex deployment. It signs in with the test
 * sign-in (convex/e2e.ts), which needs E2E_AUTH_SECRET in .env.local and the same value on the
 * dev deployment. Each sign-in puts the test user's data back to the fixture. Without the
 * secret, or against a deployed site (E2E_BASE_URL), these tests are skipped.
 */

try {
  process.loadEnvFile('.env.local')
} catch {
  // No local env file, as in CI: the tests below skip.
}

const SECRET = process.env.E2E_AUTH_SECRET
const CONVEX_URL = process.env.VITE_CONVEX_URL

test.skip(
  !SECRET || !CONVEX_URL || Boolean(process.env.E2E_BASE_URL),
  'Needs E2E_AUTH_SECRET and VITE_CONVEX_URL in .env.local, against the local dev server.',
)
// One test user, reset on every sign-in, so these run one at a time.
test.describe.configure({ mode: 'serial' })

const signInRef = makeFunctionReference<
  'action',
  { provider: string; params: Record<string, string> },
  { tokens?: { token: string; refreshToken: string } | null }
>('auth:signIn')

/** Signs in as the test user, resetting their data, and returns the session tokens. */
async function signIn() {
  const client = new ConvexHttpClient(CONVEX_URL!)
  const result = await client.action(signInRef, { provider: 'e2e', params: { secret: SECRET! } })
  if (!result.tokens)
    throw new Error('The test sign-in was refused. Is E2E_AUTH_SECRET set on dev?')
  return result.tokens
}

/** Opens the app as the test user, with the session where Convex Auth's client looks for it. */
async function openSignedIn(page: Page, path = '/app') {
  const { token, refreshToken } = await signIn()
  const namespace = CONVEX_URL!.replace(/[^a-zA-Z0-9]/g, '')
  await page.addInitScript(
    ([ns, jwt, refresh]) => {
      localStorage.setItem(`__convexAuthJWT_${ns}`, jwt!)
      localStorage.setItem(`__convexAuthRefreshToken_${ns}`, refresh!)
    },
    [namespace, token, refreshToken],
  )
  await page.goto(path)
  const heading =
    path === '/app'
      ? page.getByRole('heading', { level: 1, name: 'Welcome back, Test' })
      : page.locator('main#main-content h1')
  await expect(heading).toBeVisible({ timeout: 20_000 })
}

// A test may resume the automation, which books a real run; signing in again cancels it.
test.afterAll(async () => {
  if (SECRET && CONVEX_URL && !process.env.E2E_BASE_URL) await signIn()
})

test('home shows the status, the figures, the next post and what went out', async ({ page }) => {
  await openSignedIn(page)
  await expect(page.locator('.app-home-status')).toHaveText(
    // The fixture's next run is the coming 09:00 UTC: today before then, tomorrow after.
    /^All good\. The next post goes out (today|tomorrow), 09:00\.$/,
  )
  const stats = page.locator('.app-stats')
  await expect(stats).toContainText('Free runs left8 of 10')

  const upNext = page.locator('section', { has: page.getByRole('heading', { name: 'Up next' }) })
  await expect(upNext).toContainText('Hunt won the title at Fuji')
  await expect(upNext).toContainText('Scheduled')

  const recent = page.locator('section', {
    has: page.getByRole('heading', { name: 'Recent posts' }),
  })
  await expect(recent).toContainText('Senna won the title at Suzuka')
  await expect(recent).toContainText('Posted')
  await expect(recent.getByRole('link', { name: /^Open in Buffer/ })).toHaveAttribute(
    'href',
    'https://publish.buffer.com/posts/e2e-sent',
  )
})

test('the week strip opens a day’s run, including the failed one', async ({ page }) => {
  await openSignedIn(page)
  const strip = page.getByRole('list', { name: 'Posts in the last seven days' })
  await expect(strip.getByRole('link')).toHaveCount(2)
  const failed = strip.getByRole('link', { name: /run failed\. Open the run\./ })
  await expect(failed).toHaveText('!')
  await failed.click()
  await expect(page).toHaveURL(/\/app\/a\/[^/]+\/runs\/[^/]+$/)
  await expect(page.getByText('Research returned nothing usable.').first()).toBeVisible()
  // A failed run offers its next step on the spot. Not pressed: it would start a real run.
  await expect(page.getByRole('button', { name: 'Run again' })).toBeEnabled()
  await page.getByRole('link', { name: 'Change the playbook' }).click()
  await expect(page).toHaveURL(/\/app\/a\/[^/?]+$/)
})

test('unfinished setup restores its answers and step after navigation and refresh', async ({
  page,
}) => {
  await openSignedIn(page, '/app/new')
  await page.locator('.setup-answer textarea').fill('Local food stories for our community')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Where should it post?' })).toBeVisible()
  await expect(
    page.getByText('Draft saved in this browser for seven days.', { exact: true }),
  ).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'App', exact: true })
  await nav.getByRole('link', { name: 'Home', exact: true }).click()
  await nav.getByRole('link', { name: 'New automation', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Where should it post?' })).toBeVisible()
  await expect(page.locator('.setup-answers')).toContainText('Local food stories for our community')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Where should it post?' })).toBeVisible()
  await expect(page.getByText('Draft restored.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.locator('.setup-answer textarea')).toHaveValue(
    'Local food stories for our community',
  )
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Start over', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Keep my answers' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Where should it post?' })).toBeVisible()
  await page.getByRole('button', { name: 'Start over', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start over', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'What should it research?' })).toBeVisible()
  await expect(page.locator('.setup-answer textarea')).toHaveValue('')
  await page.reload()
  await expect(page.locator('.setup-answer textarea')).toHaveValue('')
})

test('a refused pause rolls back the row and sidebar and explains the failure', async ({
  page,
}) => {
  let rejectPause: (() => void) | undefined
  await page.routeWebSocket(/convex\.cloud/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const payload = JSON.parse(String(message))
      if (payload.type === 'Mutation' && payload.udfPath === 'automations:setStatus') {
        rejectPause = () =>
          socket.send(
            JSON.stringify({
              type: 'MutationResponse',
              requestId: payload.requestId,
              success: false,
              result: 'This change was refused.',
              logLines: [],
            }),
          )
      } else server.send(message)
    })
  })
  await openSignedIn(page)
  const row = page.locator('.app-row', { hasText: 'F1 On This Day' })
  const side = page.locator('.app-side-group li', { hasText: 'F1 On This Day' })
  await row.getByRole('button', { name: /^Pause/ }).click()
  await expect(row).toContainText('paused')
  await expect(side).toContainText('paused')
  await expect.poll(() => Boolean(rejectPause)).toBe(true)
  rejectPause!()
  await expect(row.getByRole('button', { name: /^Pause/ })).toBeEnabled()
  await expect(row.getByRole('alert')).toContainText('This change was refused.')
  await expect(side).not.toContainText('paused')
})

test('pause updates immediately offline, stays labelled unsaved, and confirms on reconnect', async ({
  page,
}) => {
  await openSignedIn(page)
  const row = page.locator('.app-row', { hasText: 'F1 On This Day' })
  const side = page.locator('.app-side-group li', { hasText: 'F1 On This Day' })
  await page.context().setOffline(true)
  try {
    await expect(page.getByRole('status', { name: 'Connection status' })).toContainText(
      'You’re offline.',
    )
    await row.getByRole('button', { name: /^Pause/ }).click()
    await expect(row).toContainText('paused')
    await expect(side).toContainText('paused')
    await expect(page.getByRole('status', { name: 'Connection status' })).toContainText(
      'Your changes are waiting to save.',
    )
    await page.screenshot({
      path: test.info().outputPath('offline-pending.png'),
      animations: 'disabled',
    })
  } finally {
    await page.context().setOffline(false)
  }
  await expect(row.getByRole('button', { name: /^Resume/ })).toBeEnabled({ timeout: 15_000 })
  await expect(page.getByRole('status', { name: 'Connection status' })).toHaveCount(0)
})

test('app analytics sends an opaque account and excludes test traffic without leaking URLs', async ({
  page,
}) => {
  test.skip(!process.env.VITE_POSTHOG_KEY, 'Needs the optional PostHog public key in .env.local.')
  const captured: { event: string; distinct_id?: string; properties: Record<string, unknown> }[] =
    []
  await page.route('https://eu.i.posthog.com/**', async (route) => {
    const request = route.request()
    if (request.method() === 'POST' && request.url().includes('/e/')) {
      const bytes = request.postDataBuffer()
      if (bytes) {
        const text = bytes[0] === 0x1f ? gunzipSync(bytes).toString() : bytes.toString()
        const payload = JSON.parse(text)
        captured.push(...(payload.batch ?? [payload]))
      }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' })
  })
  await openSignedIn(page, '/app/settings?tab=general&private=do-not-send')
  // Playwright is correctly rejected by the SDK's bot filter. Disable that filter only in
  // this isolated test, whose ingestion requests are intercepted above, then navigate normally.
  await page.evaluate(async () => {
    const url = performance
      .getEntriesByType('resource')
      .map((row) => row.name)
      .find((resourceUrl) => resourceUrl.includes('posthog-js_dist_module'))!
    const { default: ph } = await import(url)
    ph.set_config({ opt_out_useragent_filter: true })
  })
  const navigation = page.getByRole('navigation', { name: 'App', exact: true })
  await navigation.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Welcome back, Test' })).toBeVisible()
  await navigation.getByRole('link', { name: 'Settings', exact: true }).click()

  await expect
    .poll(
      () =>
        captured.filter(
          (event) => event.event === '$pageview' && event.properties.page === '/app/settings',
        ).length,
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0)
  const view = captured.find(
    (event) => event.event === '$pageview' && event.properties.page === '/app/settings',
  )!
  expect(view.properties).toMatchObject({
    environment: 'dev',
    analytics_version: 2,
    is_internal: true,
    page: '/app/settings',
  })
  expect(view.distinct_id ?? view.properties.distinct_id).toMatch(/^account:/)
  expect(JSON.stringify(captured)).not.toMatch(/e2e@|do-not-send/)
})

test('recent pages reopen from the live cache without a loading flash', async ({ page }) => {
  await openSignedIn(page)
  const nav = page.getByRole('navigation', { name: 'App', exact: true })
  const automation = page.locator('.app-side-group').getByRole('link', { name: /F1 On This Day/ })
  await automation.click()
  await expect(page.getByRole('heading', { level: 1, name: 'F1 On This Day' })).toBeVisible()
  await nav.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible()
  // Freeze the connection after warming these pages. A return visit must work with retained
  // subscriptions, rather than waiting for a round trip or briefly remounting a skeleton.
  await page.evaluate(() => {
    const state = { flashes: 0 }
    Object.assign(window, { cacheNavigationTest: state })
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches('.app-skeleton') || node.querySelector('.app-skeleton'))
          )
            state.flashes += 1
        }
    })
    observer.observe(document.querySelector('#main-content')!, { childList: true, subtree: true })
  })
  await page.context().setOffline(true)
  try {
    await nav.getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Welcome back, Test' })).toBeVisible()
    await automation.click()
    await expect(page.getByRole('heading', { level: 1, name: 'F1 On This Day' })).toBeVisible()
    await nav.getByRole('link', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toBeVisible()
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { cacheNavigationTest: { flashes: number } }).cacheNavigationTest
            .flashes,
      ),
    ).toBe(0)
  } finally {
    await page.context().setOffline(false)
  }
})

test('pausing from the row stops the schedule, and resuming starts it again', async ({ page }) => {
  await openSignedIn(page)
  const row = page.locator('.app-row', { hasText: 'F1 On This Day' })
  await row.getByRole('button', { name: /^Pause/ }).click()
  await expect(row.getByRole('button', { name: /^Resume/ })).toBeVisible()
  await expect(row).toContainText('paused')
  await expect(page.locator('.app-side-group li', { hasText: 'F1 On This Day' })).toContainText(
    'paused',
  )
  await row.getByRole('button', { name: /^Resume/ }).click()
  await expect(row.getByRole('button', { name: /^Pause/ })).toBeVisible()
  await expect(row).toContainText('Next run')
})

test('home fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await openSignedIn(page)
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  const strip = page.getByRole('list', { name: 'Posts in the last seven days' })
  const next = page.locator('.app-row-next')
  const [stripBox, nextBox] = [await strip.boundingBox(), await next.boundingBox()]
  // The next run sits under the strip, not on top of it.
  expect(nextBox!.y).toBeGreaterThanOrEqual(stripBox!.y + stripBox!.height)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`home passes accessibility checks in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openSignedIn(page)
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([])
  })
}

test('signing out says so, and never shows the signing-in screen on the way', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { __headings: seen })
    new MutationObserver(() => {
      const heading = document.querySelector('h1')?.textContent ?? ''
      if (heading && seen.at(-1) !== heading) seen.push(heading)
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  await openSignedIn(page)
  await page.evaluate(() => {
    ;(window as unknown as { __headings: string[] }).__headings.length = 0
  })
  await page.locator('.app-side-account').getByRole('button', { name: 'Sign out' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sign in to Dispatchlet' }),
  ).toBeVisible()
  const headings = await page.evaluate(
    () => (window as unknown as { __headings: string[] }).__headings,
  )
  expect(headings).not.toContain('Signing you in')
  expect(headings.at(-1)).toBe('Sign in to Dispatchlet')
})

test('each page names the tab and takes focus to its heading', async ({ page }) => {
  await openSignedIn(page)
  await expect(page).toHaveTitle('Home | Dispatchlet')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.locator('.app-row-title').first().click()
  await expect(page).toHaveTitle('F1 On This Day | Dispatchlet')
  await expect(page.getByRole('heading', { level: 1, name: 'F1 On This Day' })).toBeFocused()
  await page.locator('.app-tabs').first().getByRole('link', { name: /^Runs/ }).click()
  await page.locator('.app-runs a').first().click()
  await expect(page).toHaveTitle(/^Scheduled run, .+ · F1 On This Day \| Dispatchlet$/)
  await expect(
    page.locator('.app-crumbs').getByRole('link', { name: 'F1 On This Day' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('automation tabs live in the address, so Back and shared links keep them', async ({
  page,
}) => {
  await openSignedIn(page)
  await page.locator('.app-row-title').first().click()
  const tabs = page.getByRole('navigation', { name: 'Sections' })
  await expect(tabs.getByRole('link', { name: 'Playbook' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: /^Runs/ }).click()
  await expect(page).toHaveURL(/\?tab=runs$/)
  await expect(page.locator('.app-runs')).toBeVisible()
  await page.goBack()
  await expect(tabs.getByRole('link', { name: 'Playbook' })).toHaveAttribute('aria-current', 'page')
  await page.goto(page.url().replace(/(\?.*)?$/, '?tab=schedule'))
  await expect(tabs.getByRole('link', { name: 'Schedule' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('radiogroup', { name: 'How posts reach Buffer' })).toBeVisible()
})

test('the automation tabs and the run page pass accessibility checks', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSignedIn(page)
  await page.locator('.app-row-title').first().click()
  const base = page.url().split('?')[0]!
  const failures: string[] = []
  for (const [path, ready] of [
    [base, '.app-playbook'],
    [`${base}?tab=schedule`, '[role="radiogroup"]'],
    [`${base}?tab=card`, '.card-preview img'],
    [`${base}?tab=runs`, '.app-runs'],
  ] as const) {
    await page.goto(path)
    await page.locator(ready).first().waitFor()
    const { violations } = await new AxeBuilder({ page }).analyze()
    failures.push(
      ...violations.map((v) => `${path}: ${v.id} ${v.nodes.map((n) => n.target).join(', ')}`),
    )
  }
  await page.locator('.app-runs a').first().click()
  // Wait for the run page itself, not the automation page's heading on its way out.
  await expect(page).toHaveURL(/\/runs\//)
  await expect(page.getByRole('heading', { level: 1, name: /run, / })).toBeVisible()
  await expect(page.locator('.app-skeleton')).toHaveCount(0)
  const { violations } = await new AxeBuilder({ page }).analyze()
  failures.push(...violations.map((v) => `run: ${v.id} ${v.nodes.map((n) => n.target).join(', ')}`))
  expect(failures).toEqual([])
})

test('the card tab previews a design as it changes, and saves themes', async ({ page }) => {
  await openSignedIn(page)
  await page.locator('.app-row-title').first().click()
  await page.goto(`${page.url().split('?')[0]}?tab=card`)
  const preview = page.locator('.card-preview img')
  await expect(preview).toBeVisible({ timeout: 20_000 })
  const first = await preview.getAttribute('src')
  await page.getByLabel('Band').check()
  await expect(preview).not.toHaveAttribute('src', first!, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Add a theme' }).click()
  const theme = page.locator('.card-theme').last()
  await theme.getByLabel('Name').fill('Ferrari')
  await theme.getByLabel('Background hex').fill('#a50f15')
  await theme.getByLabel('Keywords').fill('Ferrari, Leclerc')
  // The test account has no Buffer channels stored, so there is no other network to offer.
  await expect(page.getByText('This automation posts to no other networks.')).toBeVisible()
  await page.getByRole('button', { name: 'Save design' }).click()
  await expect(page.getByText('Saved. New cards use it from the next run.')).toBeVisible()
  await expect(page.locator('.card-preview')).toHaveAttribute('aria-busy', 'false', {
    timeout: 20_000,
  })
  await page.locator('.card-preview').screenshot({ path: 'test-results/card-preview.png' })
  await page.reload()
  await expect(page.locator('.card-theme legend').filter({ hasText: 'Ferrari' })).toBeVisible()
})

test('a post’s card can be reworded and reset before it leaves', async ({ page }) => {
  await openSignedIn(page)
  await page.locator('.app-row-title').first().click()
  await page.locator('.app-tabs').first().getByRole('link', { name: /^Runs/ }).click()
  await page.locator('.app-runs li').filter({ hasText: 'Dry run' }).getByRole('link').click()
  await expect(page).toHaveURL(/\/runs\//)
  await page.getByRole('button', { name: 'Show the card' }).click()
  const preview = page.locator('.post-card .card-preview img')
  await expect(preview).toBeVisible({ timeout: 20_000 })
  const first = await preview.getAttribute('src')
  // The post is a carousel: its second slide is a fact, drawn on its own.
  await page.locator('.post-card .app-radio', { hasText: '2' }).click()
  await expect(preview).not.toHaveAttribute('src', first!, { timeout: 20_000 })
  await page.locator('.post-card .app-radio', { hasText: '1' }).click()
  await page.getByRole('button', { name: 'Edit the card' }).click()
  await page.getByRole('button', { name: 'Add a fact slide' }).click()
  await page.getByRole('textbox', { name: 'Slide 3' }).fill('Norris won from pole.')
  const headline = page.getByRole('textbox', { name: /^Headline/ })
  await headline.fill('Mercedes clinch the title')
  await headline.press('End')
  await headline.press('Enter')
  await headline.pressSequentially('as Norris wins')
  await page.locator('.post-card .app-radio', { hasText: 'Centre' }).click()
  await page.locator('.post-card .app-radio', { hasText: 'Middle' }).click()
  await page.getByRole('combobox', { name: /^Layout/ }).selectOption('band')
  await expect(preview).not.toHaveAttribute('src', first!, { timeout: 20_000 })
  await expect(page.locator('.post-card .card-preview')).toHaveAttribute('aria-busy', 'false', {
    timeout: 20_000,
  })
  await page.locator('.post-card').screenshot({ path: 'test-results/post-card-editor.png' })
  await page.getByRole('button', { name: 'Save card' }).click()
  await expect(page.getByRole('button', { name: 'Edit the card' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Show the card' }).click()
  await page.getByRole('button', { name: 'Edit the card' }).click()
  await expect(page.getByRole('textbox', { name: /^Headline/ })).toHaveValue(
    'Mercedes clinch the title\nas Norris wins',
  )
  await expect(page.getByRole('radio', { name: 'Centre' })).toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Slide 3' })).toHaveValue('Norris won from pole.')
  await page.getByRole('button', { name: 'Back to the design’s settings' }).click()
  await expect(page.getByRole('radio', { name: 'Left' })).toBeChecked()
})

test('on a phone the Menu opens the whole side bar and gives focus back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openSignedIn(page)
  const menu = page.getByRole('button', { name: 'Menu' })
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await menu.click()
  const side = page.locator('#app-side')
  await expect(side.getByRole('link', { name: 'New automation' })).toBeVisible()
  await expect(side.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await expect(side.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await menu.click()
  await side.getByRole('link', { name: /F1 On This Day/ }).click()
  await expect(page).toHaveTitle('F1 On This Day | Dispatchlet')
  await expect(side.getByRole('link', { name: 'New automation' })).toBeHidden()
})

test('settings splits everyday settings from developer tools, and old links still land', async ({
  page,
}) => {
  await openSignedIn(page, '/app/settings')
  const tabs = page.getByRole('navigation', { name: 'Settings', exact: true })
  await expect(tabs.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'API tokens' })).toHaveCount(0)
  await tabs.getByRole('link', { name: 'Developers' }).click()
  await expect(page).toHaveURL(/\?tab=developers$/)
  await expect(page.getByRole('heading', { name: 'API tokens' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Notifications' })).toHaveCount(0)
  await page.goto(page.url().replace(/\?.*$/, '#webhooks'))
  await expect(tabs.getByRole('link', { name: 'Developers' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('heading', { name: 'Webhooks' })).toBeInViewport()
})

test('on a phone the settings sections are a row of chips that stays in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openSignedIn(page, '/app/settings')
  const index = page.getByRole('navigation', { name: 'Settings sections' })
  const chip = (name: string) => index.getByRole('link', { name, exact: true })
  await expect(chip('Account')).toHaveAttribute('aria-current', 'true')
  // One row, not wrapped lines.
  const tops = await index
    .getByRole('link')
    .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)

  // Time zone sits near the end and never reaches the top, but a tap still marks it.
  await chip('Time zone').click()
  await expect(chip('Time zone')).toHaveAttribute('aria-current', 'true')
  await expect(chip('Time zone')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('heading', { name: 'Time zone' })).toBeInViewport()
  const navBottom = await index.evaluate((n) => n.getBoundingClientRect().bottom)
  const headingTop = await page
    .getByRole('heading', { name: 'Time zone' })
    .evaluate((h) => h.getBoundingClientRect().top)
  expect(headingTop).toBeGreaterThan(navBottom)

  await page.mouse.wheel(0, -100_000)
  await expect(chip('Account')).toHaveAttribute('aria-current', 'true')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`settings on a phone passes accessibility checks in ${colorScheme} mode`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await openSignedIn(page, '/app/settings')
    await expect(page.getByRole('heading', { name: 'Delete account' })).toBeAttached()
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    ).toEqual([])
  })
}

test('setup keeps the examples behind a link, and one fills in the answers', async ({ page }) => {
  await openSignedIn(page, '/app/new')
  // The person's own idea comes first: no example buttons until they ask for them.
  await expect(page.locator('.setup-template')).toHaveCount(0)
  await page.getByRole('button', { name: 'Need ideas? See some examples' }).click()
  const ideas = page.getByRole('dialog', { name: 'Ideas to start from' })
  await expect(ideas).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ideas).not.toBeVisible()
  await page.getByRole('button', { name: 'Need ideas? See some examples' }).click()
  const first = ideas.locator('.setup-template').first()
  const name = (await first.locator('strong').textContent())!
  await first.click()
  await expect(ideas).not.toBeVisible()
  await expect(page.getByText('Where should it post?')).toBeVisible()
  expect(name.length).toBeGreaterThan(0)
})
