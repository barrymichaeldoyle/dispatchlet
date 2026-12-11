import { useMutation } from 'convex/react'
import { useState } from 'react'
import { api } from '../../convex/_generated/api'

export function SidebarPrivacySetting({ hideEmail }: { hideEmail: boolean }) {
  const save = useMutation(api.users.setSidebarPrivacy)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  return (
    <section className="app-section" aria-labelledby="privacy-title">
      <h2 id="privacy-title">Privacy</h2>
      <ul className="app-choices">
        <li data-checked={hideEmail}>
          <label>
            <input
              type="checkbox"
              checked={hideEmail}
              disabled={state === 'saving'}
              onChange={(event) => {
                setState('saving')
                void save({ hideSidebarEmail: event.target.checked })
                  .then(() => setState('saved'))
                  .catch(() => setState('failed'))
              }}
            />
            <span>Hide email in sidebar</span>
            <span className="app-muted">
              Keep your email out of the sidebar while streaming or sharing your screen.{' '}
              <span className="app-copy-next">
                Saved across devices. Your email still appears in Account settings.
              </span>
            </span>
          </label>
        </li>
      </ul>
      <p className="app-muted" role="status">
        {state === 'saving'
          ? 'Saving'
          : state === 'saved'
            ? 'Saved'
            : state === 'failed'
              ? 'Not saved. Try again.'
              : ''}
      </p>
    </section>
  )
}
