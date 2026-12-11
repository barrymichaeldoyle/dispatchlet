import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ChannelMark } from './brand-icons'
afterEach(cleanup)

it('renders opaque white lettering inside the coloured network badges', () => {
  for (const channel of ['LinkedIn', 'Facebook', 'Mastodon']) {
    const { unmount } = render(<ChannelMark channel={channel} size={24} />)
    const mark = screen.getByRole('img', { name: channel })
    expect(mark.querySelector('[fill="#fff"]')).toBeTruthy()
    expect(mark.querySelector('path[fill-rule="evenodd"]')).toBeTruthy()
    unmount()
  }
})

it('uses an official monochrome Instagram glyph instead of a hand-built gradient', () => {
  render(<ChannelMark channel="Instagram" />)
  const mark = screen.getByRole('img', { name: 'Instagram' })
  expect(mark.querySelector('path')).toBeTruthy()
  expect(mark.querySelector('radialGradient')).toBeNull()
})
