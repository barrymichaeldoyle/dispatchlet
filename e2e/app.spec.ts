import { expect, test } from '@playwright/test'

test('the app page offers Buffer sign-in and stays out of search', async ({ page, request }) => {
  await page.goto('/app')
  await expect(page.getByRole('heading', { name: 'Sign in to Dispatchlet' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Buffer' })).toBeEnabled()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).not.toContain('/app')
})

test('the server sends a neutral app shell before it can read the browser session', async ({
  request,
}) => {
  const html = await (await request.get('/app/settings')).text()
  expect(html).toContain('app-loading-side')
  expect(html).not.toContain('<h1>Signing you in</h1>')
})

test('a saved session restores into the app skeleton on refresh', async ({ page }, testInfo) => {
  // Hold session validation open so the refresh state can be inspected.
  await page.routeWebSocket(/convex\.cloud/, () => {})
  await page.addInitScript(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('__convexAuthJWT_'))
    if (!key) {
      for (const namespace of [
        'httpspolitemarlin194convexcloud',
        'httpsamiablemosquito364convexcloud',
      ]) {
        localStorage.setItem(`__convexAuthJWT_${namespace}`, 'header.eyJleHAiOjQxMDI0NDQ4MDB9.sig')
      }
    }
  })
  await page.goto('/app')
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Signing you in' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Signing you in' })).toHaveCount(0)
  await page.screenshot({
    path: testInfo.outputPath('session-restore.png'),
    animations: 'disabled',
  })
})

test('a start link goes straight on to Buffer, and only once', async ({ page }) => {
  // With no answer from Convex the page stays on its way out, where it can be looked at.
  await page.routeWebSocket(/convex\.cloud/, () => {})
  await page.goto('/app?signin')
  await expect(page.getByRole('heading', { name: 'Signing you in' })).toBeVisible()
  await expect(page.locator('.signin-steps [data-active="true"]')).toHaveText('Opening Buffer.')
  await expect(page.getByRole('button', { name: 'Sign in with Buffer' })).toHaveCount(0)
  await expect(page).toHaveURL(/\/app$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Sign in to Dispatchlet' })).toBeVisible()
})

test('the launch-list link opens the landing page straight into the demo', async ({ page }) => {
  await page.goto('/?demo')
  await expect(page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})

test('settings sits behind the same sign-in and stays out of search', async ({ page }) => {
  await page.goto('/app/settings')
  await expect(page.getByRole('heading', { name: 'Sign in to Dispatchlet' })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
})

test('after deleting an account, the sign-in page says so', async ({ page }) => {
  await page.goto('/app?deleted')
  await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Buffer' })).toBeEnabled()
})
