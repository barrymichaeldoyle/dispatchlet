import { useEffect, type ReactNode } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { analyticsPath } from './privacy'
import { track, initializeAnalytics, watchErrors } from './track'

export default function PostHogProvider({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  useEffect(() => {
    // Authenticated app views wait for the account identity in AppAnalytics.
    if (/^\/app(\/|$)/.test(pathname)) return
    track('$pageview', {
      page: analyticsPath(pathname),
      $current_url: `${window.location.origin}${analyticsPath(pathname)}`,
    })
  }, [pathname])
  useEffect(() => {
    watchErrors()
  }, [])
  useEffect(() => {
    const start = () => {
      void initializeAnalytics()
    }
    if ('requestIdleCallback' in window) {
      const idle = window.requestIdleCallback(start, { timeout: 2000 })
      return () => window.cancelIdleCallback(idle)
    }
    const timer = globalThis.setTimeout(start, 1000)
    return () => globalThis.clearTimeout(timer)
  }, [])
  return <>{children}</>
}
