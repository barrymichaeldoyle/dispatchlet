import type { OptimisticLocalStore } from 'convex/browser'
import type { FunctionArgs } from 'convex/server'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { nextRunAt, type Cadence } from '../../convex/lib/schedule'

/** Update every representation together. Convex removes this layer on success or rejection. */
export function optimisticAutomationStatus(
  store: OptimisticLocalStore,
  { id, status }: FunctionArgs<typeof api.automations.setStatus>,
) {
  const patch = <T extends { cadence: unknown; timezone: string }>(automation: T) => ({
    ...automation,
    status,
    nextRunAt:
      status === 'active'
        ? nextRunAt(automation.cadence as Cadence, automation.timezone, Date.now())
        : null,
  })
  const detail = store.getQuery(api.automations.get, { id })
  if (detail) store.setQuery(api.automations.get, { id }, patch(detail))
  const list = store.getQuery(api.automations.list, {})
  if (list)
    store.setQuery(
      api.automations.list,
      {},
      list.map((a) => (a._id === id ? patch(a) : a)),
    )
  const home = store.getQuery(api.automations.dashboard, {})
  if (home) {
    const automations = home.automations.map((a) => (a._id === id ? patch(a) : a))
    const next = automations
      .filter((a) => a.status === 'active' && a.nextRunAt !== null)
      .sort((a, b) => a.nextRunAt! - b.nextRunAt!)[0]
    store.setQuery(
      api.automations.dashboard,
      {},
      { ...home, automations, nextRunAt: next?.nextRunAt ?? null, nextRunName: next?.name ?? null },
    )
  }
}

export function useAutomationStatus() {
  return useMutation(api.automations.setStatus).withOptimisticUpdate(optimisticAutomationStatus)
}
