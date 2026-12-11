import { expect, test } from 'vitest'
import { analyticsPath, sanitizeAnalyticsProperties } from './privacy'
test('groups dynamic pages without disclosing resource IDs or share tokens', () => {
  expect(analyticsPath('/app/a/private-id/runs/private-run')).toBe(
    '/app/a/:automationId/runs/:runId',
  )
  expect(analyticsPath('/r/secret-token')).toBe('/r/:token')
})
test('removes query strings and secrets from automatic and nested identity URL properties', () => {
  const clean = sanitizeAnalyticsProperties({
    $current_url: 'https://dispatchlet.com/app/settings?email=private@example.com#api',
    $pathname: '/app/a/private-id',
    $set_once: { $initial_current_url: 'https://dispatchlet.com/r/secret?code=oauth-code' },
    page: '/app/settings',
  })
  expect(JSON.stringify(clean)).not.toMatch(/private|secret|oauth-code/)
  expect(clean.$current_url).toBe('https://dispatchlet.com/app/settings')
})
