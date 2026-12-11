import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SidebarScroll } from './sidebar-scroll'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('keeps an overflow indicator visible and moves its thumb as the list scrolls', () => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(500)
  const { container } = render(
    <SidebarScroll label="Channels">
      <ul>
        <li>A channel</li>
      </ul>
    </SidebarScroll>,
  )
  const viewport = screen.getByRole('region', { name: 'Channels' })
  expect(viewport.tabIndex).toBe(0)
  const thumb = container.querySelector<HTMLElement>('.sidebar-scroll-thumb')!
  expect(thumb.style.height).toBe('24px')
  viewport.scrollTop = 200
  fireEvent.scroll(viewport)
  expect(thumb.style.top).toBe('38px')
})

it('does not show a scrollbar or add a tab stop when every item fits', () => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(100)
  const { container } = render(<SidebarScroll label="Channels">A channel</SidebarScroll>)
  expect(container.querySelector('.sidebar-scroll-track')).toBeNull()
  expect(screen.getByRole('region', { name: 'Channels' }).hasAttribute('tabindex')).toBe(false)
})
