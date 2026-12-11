import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { SidebarIdentity } from './sidebar-identity'

const save = vi.fn()
vi.mock('convex/react', () => ({ useMutation: () => save }))
const { SidebarPrivacySetting } = await import('./sidebar-privacy-setting')
afterEach(() => {
  cleanup()
  save.mockReset()
})

it('removes the email from visible text and attributes, including the name fallback', () => {
  for (const name of ['Barry Doyle', null, 'private@example.com']) {
    const { container, unmount } = render(
      <SidebarIdentity name={name} email="private@example.com" image={null} hideEmail />,
    )
    expect(container.innerHTML).not.toContain('private@example.com')
    expect(container.textContent).toContain(name === 'Barry Doyle' ? name : 'Your account')
    unmount()
  }
})

it('shows the email when the preference is off', () => {
  render(
    <SidebarIdentity
      name="Barry Doyle"
      email="private@example.com"
      image={null}
      hideEmail={false}
    />,
  )
  expect(screen.getByText('private@example.com').getAttribute('title')).toBe('private@example.com')
})

it('saves the setting and reports a failure so it can be retried', async () => {
  const user = userEvent.setup()
  save.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(null)
  render(<SidebarPrivacySetting hideEmail={false} />)
  await user.click(screen.getByRole('checkbox', { name: /Hide email in sidebar/ }))
  expect(save).toHaveBeenLastCalledWith({ hideSidebarEmail: true })
  expect(screen.getByRole('status').textContent).toBe('Not saved. Try again.')
  await user.click(screen.getByRole('checkbox', { name: /Hide email in sidebar/ }))
  expect(screen.getByRole('status').textContent).toBe('Saved')
})
