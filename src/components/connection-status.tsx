import { useConvexConnectionState } from 'convex/react'
import { useEffect, useState, useSyncExternalStore } from 'react'

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback)
  window.addEventListener('offline', callback)
  return () => {
    window.removeEventListener('online', callback)
    window.removeEventListener('offline', callback)
  }
}
const onlineSnapshot = () => navigator.onLine

/** The data can stay on screen while the connection recovers; pending writes need an honest label. */
export function ConnectionStatus() {
  const connection = useConvexConnectionState()
  const online = useSyncExternalStore(subscribeOnline, onlineSnapshot, () => true)
  const pending = connection.inflightMutations > 0
  const waiting = !connection.isWebSocketConnected || pending
  const [settled, setSettled] = useState(false)
  if (!waiting && settled) setSettled(false)
  useEffect(() => {
    if (!waiting) return
    const timer = window.setTimeout(() => setSettled(true), 600)
    return () => window.clearTimeout(timer)
  }, [waiting])
  if (online && (!waiting || !settled)) return null
  const disconnected = !online || !connection.isWebSocketConnected
  const state = !online ? 'offline' : disconnected ? 'reconnecting' : 'saving'
  return (
    <p className="app-sync-status" data-state={state} role="status" aria-label="Connection status">
      <span className="app-sync-dot" aria-hidden="true" />
      <span>
        {!online ? 'You’re offline.' : disconnected ? 'Reconnecting…' : 'Saving changes…'}{' '}
        {disconnected
          ? pending
            ? 'Your changes are waiting to save. Keep this tab open.'
            : 'Updates are paused. Your last loaded data is still available.'
          : 'Waiting for confirmation.'}
      </span>
    </p>
  )
}
