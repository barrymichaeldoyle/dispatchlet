import { useLocation } from '@tanstack/react-router'
import { useEffect } from 'react'
import { analyticsPath } from '../integrations/posthog/privacy'
import { setAnalyticsIdentity, track } from '../integrations/posthog/track'

export function AppAnalytics({
  id,
  internal,
  plan,
}: {
  id: string
  internal: boolean
  plan: boolean
}) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const tab = useLocation({ select: (location) => location.search.tab })
  useEffect(() => {
    setAnalyticsIdentity({ id, internal, plan })
    const page = analyticsPath(pathname)
    track('$pageview', { page, $current_url: `${window.location.origin}${page}` })
  }, [id, internal, plan, pathname])
  useEffect(() => {
    if (tab && ['developers', 'playbook', 'schedule', 'card', 'runs'].includes(tab))
      track('app_tab_viewed', { page: analyticsPath(pathname), tab })
  }, [pathname, tab])
  return null
}
