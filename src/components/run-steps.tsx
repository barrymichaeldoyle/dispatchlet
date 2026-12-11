import type { CSSProperties, ReactNode } from 'react'
import { BrandText } from './brand-text'
import { Icon } from './flow-icon'
import { ChannelMark } from './brand-icons'
import { PostPreview } from './post-preview'
import { NextDay } from './next-day'
import { SetupAnswers, SetupQuestions } from './setup-form'
import { StepArt, type StepArtKind } from './step-art'
import { ACCOUNT, CANDIDATES, PREVIOUS_POST, RULES, STORIES } from '../lib/example-run'
import { useOnceInView } from '../lib/use-once-in-view'

/**
 * Pieces of the real demo UI, frozen at the moment that explains each step. "done" is the
 * finished state and the default, so the page reads correctly without JavaScript; "waiting"
 * is the state just before it, shown only until the piece scrolls into view.
 */
function Swap({ before, after }: { before: ReactNode; after: ReactNode }) {
  return (
    <span className="step-swap">
      <span data-phase="before" aria-hidden="true">
        {before}
      </span>
      <span data-phase="after">{after}</span>
    </span>
  )
}

function BriefFragment() {
  // The question is still being answered here, so the button has not been pressed yet.
  const submit = (
    <div className="flow-submit-row">
      <span />
      <span className="flow-submit">
        Create playbook
        <Icon kind="arrow" />
      </span>
    </div>
  )
  // The question about repeats and slow news days says most about what to expect.
  return (
    <div className="step-brief flow-prompt is-asking">
      <SetupQuestions still={5} />
      <div className="setup-side">
        <SetupAnswers />
        {submit}
      </div>
    </div>
  )
}

function PlaybookFragment() {
  return (
    <div className="flow-playbook step-playbook">
      <div className="flow-document-title">
        <span>{ACCOUNT.name}</span>
        <span className="flow-tag">Playbook</span>
      </div>
      <p className="flow-playbook-note">The instructions it follows on every run.</p>
      {RULES.map(([name, value], index) => (
        <div className="flow-rule" key={name} style={{ '--step-index': index } as CSSProperties}>
          <span>
            <BrandText>{name}</BrandText>
          </span>
          <p>{value}</p>
        </div>
      ))}
    </div>
  )
}

function ResearchFragment({ withMatch = true }: { withMatch?: boolean }) {
  return (
    <div className={`step-research flow-research ${withMatch ? '' : 'is-solo'}`}>
      <div className="flow-candidates">
        <strong>Stories found</strong>
        <ul>
          {CANDIDATES.map(([title, status, source], index) => (
            <li
              key={title}
              className={index < 3 ? 'is-selected' : index === 3 ? 'is-duplicate' : ''}
              data-state="resolved"
              style={{ '--step-index': index } as CSSProperties}
            >
              <span className="flow-candidate-mark" aria-hidden="true">
                <Icon kind={index < 3 ? 'check' : 'skip'} />
              </span>
              <span>{title}</span>
              <span className="flow-candidate-source">{source}</span>
              <span className="flow-candidate-status">
                <Swap before="Checking" after={status} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      {withMatch ? (
        <div className="step-match">
          <p className="step-match-title">Why one story was skipped</p>
          <div className="flow-match">
            <div className="flow-match-card">
              <span className="flow-match-label">Found today, {CANDIDATES[3][2]}</span>
              <strong>{CANDIDATES[3][0]}</strong>
            </div>
            <p className="flow-match-link">Same story</p>
            <div className="flow-match-card is-previous">
              <span className="flow-match-label">Already posted by you</span>
              <blockquote>{PREVIOUS_POST}</blockquote>
            </div>
          </div>
          <p>You shared this one before, so it’s skipped.</p>
        </div>
      ) : null}
    </div>
  )
}

function PostsFragment() {
  const story = STORIES[0]
  return (
    <article className="flow-post flow-writing step-posts">
      <div className="flow-post-heading">
        <strong>{story.title}</strong>
        <span className="flow-tag flow-status-tag">
          <Swap before="Writing" after="2 posts ready" />
        </span>
      </div>
      <div className="flow-channel-posts">
        {story.posts.map(([channel, text], index) => (
          <div key={channel} style={{ '--step-index': index } as CSSProperties}>
            <PostPreview channel={channel} length={text.length}>
              {text}
            </PostPreview>
          </div>
        ))}
      </div>
    </article>
  )
}

function ScheduleFragment() {
  return (
    <div className="step-schedule">
      <p className="step-schedule-status">
        <BrandText>6 posts scheduled in Buffer for X and LinkedIn</BrandText>
      </p>
      <div className="flow-day" aria-hidden="true">
        {STORIES.map((story) => (
          <span
            key={story.time}
            className="flow-day-slot"
            data-revealed="true"
            style={{ left: `${((Number(story.time.slice(0, 2)) - 6) / 12) * 100}%` }}
          >
            <span className="flow-day-dot" />
            <span className="flow-day-time">{story.time}</span>
          </span>
        ))}
      </div>
      <ol className="flow-schedule">
        {STORIES.map((story, index) => (
          <li key={story.title} style={{ '--step-index': index } as CSSProperties}>
            <time>{story.time}</time>
            <div>
              <strong>{story.title}</strong>
              <span className="flow-slot-channels">
                <ChannelMark channel="X" size={12} />
                <ChannelMark channel="LinkedIn" size={12} />
                Scheduled
              </span>
            </div>
            <Icon kind="check" />
          </li>
        ))}
      </ol>
      <p className="flow-receipt">Found 5 stories. Skipped 2. Scheduled 6 posts.</p>
      <p className="flow-next">
        <Icon kind="check" /> Next run tomorrow at 08:00.
      </p>
    </div>
  )
}

/** Holds a fragment in its "before" state until it scrolls into view, then plays once. */
function StepFigure({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const [ref, state] = useOnceInView<HTMLDivElement>()

  return (
    <div ref={ref} className={`step-figure ${wide ? 'is-wide' : ''}`} data-state={state}>
      {children}
    </div>
  )
}

const STEPS: {
  art: StepArtKind
  title: string
  text: string
  figure: ReactNode
  wide?: boolean
  more?: boolean
}[] = [
  {
    art: 'brief',
    title: 'Answer a few quick questions.',
    text: 'What to research, where to post, what to avoid, which sources you prefer, and when it runs. Skip the optional ones if you like.',
    figure: <BriefFragment />,
  },
  {
    art: 'playbook',
    title: 'It writes a playbook you can edit.',
    text: 'The plain-language instructions it follows on every run: sources, voice, rules and timing. Change anything before the first run.',
    figure: <PlaybookFragment />,
  },
  {
    art: 'research',
    title: 'It finds new stories and skips repeats.',
    text: 'Before it picks anything, it checks what you’ve already posted and skips repeats. It also skips what you asked it to avoid, like brand sales.',
    figure: <ResearchFragment />,
    wide: true,
  },
  {
    art: 'posts',
    title: 'It writes a post for each channel.',
    text: 'Every story gets an X post and a LinkedIn post, each written to fit that channel.',
    figure: <PostsFragment />,
    more: true,
  },
  {
    art: 'schedule',
    title: 'It puts them in Buffer.',
    text: 'As drafts for you to approve, which is the default, or scheduled through the day once you trust it. This example schedules them.',
    figure: <ScheduleFragment />,
  },
  {
    art: 'repeat',
    title: 'Tomorrow, it runs again on its own.',
    text: 'It uses the same playbook every run, skips anything you’ve already posted or scheduled, and posts less on a slow news day.',
    figure: <NextDay />,
  },
]

export function RunSteps() {
  return (
    <section className="steps" aria-labelledby="run-steps-title">
      <div className="steps-heading">
        <h2 id="run-steps-title" tabIndex={-1}>
          One run, step by step.
        </h2>
        <p>The same run as the demo, if you’d rather read.</p>
      </div>
      <ol className="steps-summary">
        {STEPS.map((step) => (
          <li key={step.title}>
            <StepArt kind={step.art} />
            <h3>
              <BrandText>{step.title}</BrandText>
            </h3>
            <span>
              <BrandText>{step.text}</BrandText>
            </span>
          </li>
        ))}
      </ol>
      <details id="run-steps-full" className="steps-more">
        <summary>See each step with the demo’s screens</summary>
        <ol className="steps-list">
          {STEPS.map((step) => (
            <li key={step.title} className={`step ${step.wide ? 'is-wide' : ''}`}>
              <div className="step-copy">
                <StepArt kind={step.art} />
                <h3>
                  <BrandText>{step.title}</BrandText>
                </h3>
                <p>
                  <BrandText>{step.text}</BrandText>
                </p>
                {step.more ? (
                  <details className="flow-written-posts">
                    <summary>Read all six example posts</summary>
                    {STORIES.map((story) => (
                      <div key={story.title}>
                        <p className="flow-written-title">{story.title}</p>
                        {story.posts.map(([channel, text]) => (
                          <p key={channel}>
                            <strong>{channel}:</strong> {text}
                          </p>
                        ))}
                      </div>
                    ))}
                  </details>
                ) : null}
              </div>
              <StepFigure wide={step.wide}>{step.figure}</StepFigure>
            </li>
          ))}
        </ol>
      </details>
    </section>
  )
}

/** A still of the finished run, drawn from the same pieces, behind the demo's play button. */
export function RunPoster() {
  return (
    <div className="flow-poster" aria-hidden="true" inert>
      <div className="flow-poster-canvas" data-state="done">
        <div className="flow-poster-column">
          <ResearchFragment withMatch={false} />
        </div>
        <div className="flow-poster-column is-schedule">
          <ScheduleFragment />
        </div>
      </div>
    </div>
  )
}
