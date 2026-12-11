import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react'
import { BrandText } from './brand-text'
import { ChannelMark } from './brand-icons'
import { ACCOUNT, ANSWERS, CANDIDATES, STORIES } from '../lib/example-run'
import { track } from '../integrations/posthog/track'
import { useScrollable } from '../lib/use-scrollable'

/**
 * One run on an editor's desk: what it found, what it skipped and why, what it wrote, and what is
 * waiting in Buffer. The stories cross the board once when it comes into view. The last frame is
 * what the server renders, so nothing is lost without JavaScript or with reduced motion.
 */

type Found = { title: string; source: string; reason: string | null }

/** The finds in the order they came in: the two it skips arrive among the three it keeps. */
const FOUND: Found[] = (() => {
  const kept = CANDIDATES.filter(([, status]) => !status.endsWith('skipped'))
  const skipped = CANDIDATES.filter(([, status]) => status.endsWith('skipped'))
  return [kept[0], skipped[0], kept[1], skipped[1], kept[2]].map(([title, status, source]) => ({
    title,
    source,
    reason: status.endsWith('skipped') ? status.replace(', skipped', '') : null,
  }))
})()
const SKIPPED = FOUND.filter((story) => story.reason)
const POSTS = STORIES.length * STORIES[0].posts.length

/** Milliseconds from when the board comes into view. */
const T = {
  FOUND: [250, 550, 850, 1150, 1450],
  SKIP: [2050, 2500],
  WRITE: [3050, 3400, 3750],
  BUFFER: [4250, 4550, 4850],
  DONE: 5200,
} as const
const DONE = Number.POSITIVE_INFINITY
const IDLE = -1

const REDUCED = '(prefers-reduced-motion: reduce)'
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
const noop = () => () => {}

/** Sits at the end on the server and with reduced motion; otherwise plays once when in view. */
function useBoardClock(board: RefObject<HTMLElement | null>) {
  const ready = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  const motion = useSyncExternalStore(
    subscribeMotion,
    () => !window.matchMedia(REDUCED).matches,
    () => false,
  )
  const [t, setT] = useState<number | null>(null)
  const frame = useRef(0)

  const play = useCallback(() => {
    cancelAnimationFrame(frame.current)
    const start = performance.now()
    const tick = (now: number) => {
      const elapsed = now - start
      setT(elapsed >= T.DONE ? DONE : elapsed)
      if (elapsed < T.DONE) frame.current = requestAnimationFrame(tick)
    }
    setT(0)
    frame.current = requestAnimationFrame(tick)
  }, [])

  useEffect(() => {
    if (!motion || !board.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        play()
      },
      { threshold: 0.3 },
    )
    observer.observe(board.current)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [motion, board, play])

  const now = t ?? (motion ? IDLE : DONE)
  return { t: motion ? now : DONE, ready, motion, play }
}

/** Empties the board before its first paint, and fills it anyway if the app never loads. */
const PREPAINT = `(() => {
  const b = document.getElementById('hero-board');
  if (!b || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  b.dataset.idle = 'true';
  setTimeout(() => { if (!b.dataset.ready) delete b.dataset.idle; }, 4000);
})();`

export function HeroBoard() {
  const board = useRef<HTMLElement>(null)
  const { t, ready, motion, play } = useBoardClock(board)
  const done = t === DONE
  const skipIndex = (story: Found) => SKIPPED.indexOf(story)
  const at = (ms: number) => t >= ms
  // On phones the columns scroll sideways, so the board becomes a tab stop to scroll by keyboard.
  const [cols, scrollable] = useScrollable<HTMLDivElement>('x')

  return (
    <>
      <figure
        ref={board}
        id="hero-board"
        className="hero-board"
        data-ready={ready ? 'true' : undefined}
        data-idle={t === IDLE ? 'true' : undefined}
        aria-label={`One run for ${ACCOUNT.name}, an example account`}
        suppressHydrationWarning
      >
        <figcaption className="hero-board-label">
          <BrandText>{`One morning’s run for ${ACCOUNT.name}, an example account.`}</BrandText>
          <span>Daily at {ANSWERS.time}</span>
        </figcaption>
        <div
          ref={cols}
          className="hero-board-cols"
          tabIndex={scrollable ? 0 : undefined}
          role={scrollable ? 'region' : undefined}
          aria-label={scrollable ? 'The run, column by column' : undefined}
        >
          <section className="hero-board-col" aria-labelledby="board-found">
            <h2 id="board-found">
              Found <span>{FOUND.length}</span>
            </h2>
            <ol>
              {FOUND.map((story, index) => {
                const struck = story.reason !== null && at(T.SKIP[skipIndex(story)])
                return (
                  <li
                    key={story.title}
                    className="hero-board-card"
                    data-in={at(T.FOUND[index])}
                    data-struck={struck || undefined}
                  >
                    <span className="hero-board-title">{story.title}</span>
                    <small>
                      {story.source}
                      {struck ? <span className="hero-board-reason"> · {story.reason}</span> : null}
                    </small>
                  </li>
                )
              })}
            </ol>
          </section>

          <section className="hero-board-col" aria-labelledby="board-skipped">
            <h2 id="board-skipped">
              Skipped <span>{SKIPPED.length}</span>
            </h2>
            <ol>
              {SKIPPED.map((story, index) => (
                <li
                  key={story.title}
                  className="hero-board-card"
                  data-kind="skipped"
                  data-in={at(T.SKIP[index])}
                >
                  <span className="hero-board-title">{story.title}</span>
                  <small>{story.reason}</small>
                </li>
              ))}
            </ol>
          </section>

          <section className="hero-board-col" aria-labelledby="board-written">
            <h2 id="board-written">
              Written <span>{POSTS} posts</span>
            </h2>
            <ol>
              {STORIES.map((story, index) => (
                <li
                  key={story.title}
                  className="hero-board-card"
                  data-kind="post"
                  data-in={at(T.WRITE[index])}
                >
                  <p>{story.posts[0][1]}</p>
                  <span className="hero-board-channels">
                    {story.posts.map(([channel]) => (
                      <span key={channel}>
                        <ChannelMark channel={channel} size={11} />
                        {channel}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="hero-board-col" data-kind="buffer" aria-labelledby="board-buffer">
            <h2 id="board-buffer">
              <em>
                <BrandText>In Buffer</BrandText>
              </em>
              <span>Drafts</span>
            </h2>
            <ol>
              {STORIES.map((story, index) => (
                <li
                  key={story.title}
                  className="hero-board-card"
                  data-kind="draft"
                  data-in={at(T.BUFFER[index])}
                >
                  <span className="hero-board-title">{story.title}</span>
                  <small>
                    <time>{story.time}</time> · waiting for your approval
                  </small>
                </li>
              ))}
            </ol>
          </section>
        </div>
        {ready && motion ? (
          <p className="hero-board-foot">
            <button
              type="button"
              className="hero-board-replay"
              disabled={!done}
              onClick={() => {
                track('hero_run_replayed')
                play()
              }}
            >
              Replay the run
            </button>
          </p>
        ) : null}
      </figure>
      <script dangerouslySetInnerHTML={{ __html: PREPAINT }} />
    </>
  )
}
