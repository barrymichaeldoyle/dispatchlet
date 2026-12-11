import type { OptimisticLocalStore } from 'convex/browser'
import { getFunctionName } from 'convex/server'
import { afterEach, expect, test, vi } from 'vitest'
import { optimisticAutomationStatus } from './automation-status'

function localStore(entries: Record<string, unknown>) {
  const cache = new Map(Object.entries(entries))
  const store = {
    getQuery: (ref: never) => cache.get(getFunctionName(ref)),
    setQuery: (ref: never, _args: unknown, value: unknown) =>
      cache.set(getFunctionName(ref), value),
  } as unknown as OptimisticLocalStore
  return { store, cache }
}
const first = {
  _id: 'first',
  name: 'First',
  status: 'active',
  cadence: { preset: 'daily', time: '09:00', weekday: null },
  timezone: 'UTC',
  nextRunAt: 100,
}
const second = { ...first, _id: 'second', name: 'Second', nextRunAt: 200 }
afterEach(() => vi.restoreAllMocks())

test('pauses every cached representation and recomputes the next-run summary without mutating old data', () => {
  const original = { automations: [first, second], nextRunAt: 100, nextRunName: 'First' }
  const { store, cache } = localStore({
    'automations:get': first,
    'automations:list': [first, second],
    'automations:dashboard': original,
  })
  optimisticAutomationStatus(store, { id: 'first' as never, status: 'paused' })
  expect(cache.get('automations:get')).toMatchObject({ status: 'paused', nextRunAt: null })
  expect(cache.get('automations:list')).toEqual([
    expect.objectContaining({ status: 'paused' }),
    second,
  ])
  expect(cache.get('automations:dashboard')).toMatchObject({
    nextRunAt: 200,
    nextRunName: 'Second',
  })
  expect(original.automations[0]!.status).toBe('active')
})

test('resuming uses the same local-time schedule calculation as the server', () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 11, 18))
  const { store, cache } = localStore({
    'automations:get': { ...first, status: 'paused', nextRunAt: null },
  })
  optimisticAutomationStatus(store, { id: 'first' as never, status: 'active' })
  expect(cache.get('automations:get')).toMatchObject({
    status: 'active',
    nextRunAt: Date.UTC(2026, 11, 12, 9),
  })
})

test('leaves unloaded or unavailable queries alone', () => {
  const { store, cache } = localStore({ 'automations:get': null })
  expect(() =>
    optimisticAutomationStatus(store, { id: 'missing' as never, status: 'paused' }),
  ).not.toThrow()
  expect(cache.size).toBe(1)
})
