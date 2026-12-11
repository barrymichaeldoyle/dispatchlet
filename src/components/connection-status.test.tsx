import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
const connection = { isWebSocketConnected: true, inflightMutations: 0 }
vi.mock('convex/react', () => ({ useConvexConnectionState: () => connection }))
const { ConnectionStatus } = await import('./connection-status')
beforeEach(() => {
  vi.useFakeTimers()
  connection.isWebSocketConnected = true
  connection.inflightMutations = 0
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})
test('stays quiet on a healthy connection and during brief writes', () => {
  const view = render(<ConnectionStatus />)
  expect(screen.queryByRole('status')).toBeNull()
  connection.inflightMutations = 1
  view.rerender(<ConnectionStatus />)
  act(() => {
    vi.advanceTimersByTime(300)
  })
  expect(screen.queryByRole('status')).toBeNull()
})
test('labels an offline pending write and clears when it is confirmed', () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  connection.isWebSocketConnected = false
  connection.inflightMutations = 1
  const view = render(<ConnectionStatus />)
  expect(screen.getByRole('status').textContent).toContain(
    'Your changes are waiting to save. Keep this tab open.',
  )
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  connection.isWebSocketConnected = true
  connection.inflightMutations = 0
  act(() => {
    window.dispatchEvent(new Event('online'))
  })
  view.rerender(<ConnectionStatus />)
  expect(screen.queryByRole('status')).toBeNull()
})
test('shows reconnecting and slow save confirmation after a short delay', () => {
  connection.isWebSocketConnected = false
  const view = render(<ConnectionStatus />)
  act(() => {
    vi.advanceTimersByTime(650)
  })
  expect(screen.getByRole('status').textContent).toContain('Reconnecting…')
  connection.isWebSocketConnected = true
  connection.inflightMutations = 1
  view.rerender(<ConnectionStatus />)
  expect(screen.getByRole('status').textContent).toContain('Saving changes…')
})
