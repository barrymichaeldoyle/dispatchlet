import { PageSkeleton } from './page-skeleton'
import { Wordmark } from './wordmark'

/** Public, account-free placeholders while the browser restores and checks its session. */
export function AppLoading() {
  return (
    <div className="app-frame" aria-busy="true">
      <aside className="app-side app-loading-side" aria-hidden="true">
        <span className="app-gate-home">
          <Wordmark size="md" />
        </span>
        <div className="app-loading-nav">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="app-loading-list">
          <span />
          <span />
          <span />
        </div>
        <div className="app-loading-account">
          <span />
        </div>
      </aside>
      <main className="app-gate is-app">
        <div className="app-gate-inner">
          <header className="app-top" aria-hidden="true">
            <Wordmark size="md" />
          </header>
          <PageSkeleton />
        </div>
      </main>
    </div>
  )
}
