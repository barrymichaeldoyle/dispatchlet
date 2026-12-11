import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readSetupDraft, saveSetupDraft, START_ANSWERS } from '../lib/setup-draft'
const create = vi.fn()
const navigate = vi.fn()
vi.mock('convex/react', () => ({ useMutation: () => create, useAction: () => vi.fn() }))
vi.mock('convex-helpers/react/cache', async () => {
  const { getFunctionName } = await import('convex/server')
  return {
    useQuery: (reference: never) =>
      getFunctionName(reference) === 'users:viewer'
        ? { analyticsId: 'account-one' }
        : {
            channels: [
              {
                channelId: 'channel-one',
                usable: true,
                name: 'A channel',
                service: 'twitter',
                avatar: null,
              },
            ],
          },
  }
})
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
  Link: ({ children }: { children: React.ReactNode }) => <a href="/app">{children}</a>,
}))
const { NewAutomation } = await import('./app-setup')
beforeEach(() => {
  localStorage.clear()
  create.mockReset()
  navigate.mockReset()
  saveSetupDraft('account-one', {
    answers: { ...START_ANSWERS, research: 'Local food', channelIds: ['channel-one'] },
    index: 7,
    touched: [],
  })
})
afterEach(cleanup)
test('clears the saved draft only after creation succeeds', async () => {
  create.mockResolvedValue('created-one')
  render(<NewAutomation />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Create playbook' }))
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({ to: '/app/a/$id', params: { id: 'created-one' } }),
  )
  expect(readSetupDraft('account-one')).toBeNull()
})
test('keeps the complete draft after a failed creation so it can be retried', async () => {
  create.mockRejectedValue(new Error('Not saved.'))
  render(<NewAutomation />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Create playbook' }))
  await screen.findByRole('alert')
  expect(readSetupDraft('account-one')?.answers.research).toBe('Local food')
  expect(navigate).not.toHaveBeenCalled()
})
