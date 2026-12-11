import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const queries = new Map<string, unknown>()
vi.mock('convex-helpers/react/cache', async () => {
  const { getFunctionName } = await import('convex/server')
  return {
    useQuery: (ref: never, args?: { status?: string }) =>
      queries.get(`${getFunctionName(ref)}:${args?.status ?? 'all'}`),
  }
})
vi.mock('convex/react', () => ({ useMutation: () => vi.fn() }))
const { OwnerPage } = await import('./app-owner')

beforeEach(() => {
  queries.clear()
  queries.set('owner:feedback:new', {
    items: [],
    counts: { new: 0, reviewing: 0, planned: 0, done: 0, declined: 0 },
    maxGiftRuns: 100,
  })
  queries.set('owner:referrals:all', [])
  queries.set('users:ownerTotals:all', {
    accounts: 3,
    automations: 2,
    active: 2,
    runs: 6,
    failed: 0,
    costUsd: 0.12,
    costPerRunUsd: 0.02,
    posts: 4,
    sent: 3,
    outside: {
      tokens: 0,
      assistants: 0,
      tokensUsedThisMonth: 0,
      runsFromApi: 0,
      runsFromMcp: 0,
      runsFromHooks: 0,
      webhooks: 0,
      deliveries: 0,
      deliveriesOk: 0,
      hooks: 0,
    },
  })
  queries.set('buffer:myConnection:all', {
    budget: [
      { name: '1day', remaining: 180, limit: 250, resetAt: Date.UTC(2026, 11, 12) },
      { name: '30days', remaining: 6000, limit: 7500, resetAt: Date.UTC(2027, 0, 1) },
    ],
  })
})
afterEach(cleanup)

it('keeps the filters, invites and totals mounted while a new filter loads', async () => {
  const user = userEvent.setup()
  render(<OwnerPage />)
  const invites = screen.getByRole('heading', { name: 'Invites' })
  await user.click(screen.getByRole('button', { name: 'Planned 0' }))
  expect(screen.getByRole('status').textContent).toBe('Loading feedback…')
  expect(screen.getByRole('heading', { name: 'Invites' })).toBe(invites)
  expect(screen.getByRole('heading', { name: 'Every account, this month' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'New 0' }))
  expect(screen.queryByText('Loading feedback…')).toBeNull()
})

it('shows exact daily and 30-day allowances with accessible meters', () => {
  render(<OwnerPage />)
  expect(
    screen
      .getByRole('meter', { name: 'Daily allowance, calls remaining' })
      .getAttribute('aria-valuenow'),
  ).toBe('180')
  expect(
    screen
      .getByRole('meter', { name: '30-day allowance, calls remaining' })
      .getAttribute('aria-valuetext'),
  ).toBe('6,000 of 7,500 calls left')
  expect(screen.getByText('72%')).toBeTruthy()
  expect(screen.getByText('80%')).toBeTruthy()
})

it('bounds an exhausted or overfull allowance without dividing by zero', () => {
  queries.set('buffer:myConnection:all', {
    budget: [
      { name: '1day', remaining: -2, limit: 0, resetAt: Date.UTC(2026, 11, 12) },
      { name: '30days', remaining: 8000, limit: 7500, resetAt: Date.UTC(2027, 0, 1) },
    ],
  })
  render(<OwnerPage />)
  expect(screen.getByText('0%')).toBeTruthy()
  expect(screen.getByText('100%')).toBeTruthy()
  for (const meter of screen.getAllByRole('meter')) {
    expect(Number(meter.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(
      Number(meter.getAttribute('aria-valuemax')),
    )
  }
})

it('does not block feedback on unrelated sections loading', () => {
  queries.delete('owner:referrals:all')
  queries.delete('users:ownerTotals:all')
  render(<OwnerPage />)
  expect(screen.getByRole('button', { name: 'New 0' })).toBeTruthy()
  expect(screen.getByText('Loading invites…')).toBeTruthy()
  expect(screen.getByText('Loading account totals…')).toBeTruthy()
})
