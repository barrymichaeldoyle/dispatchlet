import type { ReactNode } from 'react'
import { ChannelMark } from './brand-icons'
import { ACCOUNT } from '../lib/example-run'

/** An account, shown by its initials rather than a hot-linked profile picture. */
type Author = { name: string; handle: string; initials: string }

/**
 * A post as it will look on its channel: who posts it, where, and the words. Without an author
 * it is the demo's example account.
 */
export function PostPreview({
  channel,
  length,
  author,
  children,
}: {
  channel: string
  length: number
  author?: Author
  children: ReactNode
}) {
  return (
    <div className="flow-post-preview">
      <div className="flow-post-head">
        <span className="flow-avatar" aria-hidden="true">
          <span className="flow-avatar-initials">{(author ?? ACCOUNT).initials}</span>
        </span>
        <span className="flow-post-author">
          <strong>{(author ?? ACCOUNT).name}</strong>
          <span>{author?.handle ?? (channel === 'X' ? ACCOUNT.handle : 'Page')}</span>
        </span>
        {channel === 'X' ? <span className="flow-count">{length} of 280</span> : null}
        <span className="flow-channel">
          <ChannelMark channel={channel} />
        </span>
      </div>
      <p>{children}</p>
    </div>
  )
}
