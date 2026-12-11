/** Route templates are useful for analytics; account IDs and shared-run tokens are not. */
export function analyticsPath(pathname: string): string {
  return pathname
    .replace(/^(\/app\/a\/)[^/]+/, '$1:automationId')
    .replace(/(\/runs\/)[^/]+/, '$1:runId')
    .replace(/^(\/r\/)[^/]+/, '$1:token')
}

/** Also sanitize the SDK's automatic URL properties, including identity first-touch fields. */
export function sanitizeAnalyticsProperties(
  properties: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => {
      if (value && typeof value === 'object' && !Array.isArray(value))
        return [key, sanitizeAnalyticsProperties(value as Record<string, unknown>)]
      if (typeof value === 'string' && (key.includes('url') || key.includes('referrer'))) {
        try {
          const url = new URL(value)
          return [key, `${url.origin}${analyticsPath(url.pathname)}`]
        } catch {
          return [key, '']
        }
      }
      if (key.endsWith('pathname') && typeof value === 'string')
        return [key, analyticsPath(value.split(/[?#]/)[0]!)]
      return [key, value]
    }),
  )
}
