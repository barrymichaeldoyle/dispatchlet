import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { ExampleRun, type ExampleRunHandle } from '../components/example-run'
import { HeroBoard } from '../components/hero-board'
import { InviteBanner } from '../components/invite-banner'
import { BrandText } from '../components/brand-text'
import { BufferMark } from '../components/brand-icons'
import { COMMIT_AWARD_URL, CommitAward } from '../components/commit-award'
import { SiteFooter } from '../components/site-footer'
import { PostPreview } from '../components/post-preview'
import { RunSteps } from '../components/run-steps'
import { SiteHeader } from '../components/site-header'
import { track } from '../integrations/posthog/track'

const SITE_URL = 'https://dispatchlet.com/'
const TITLE = 'Dispatchlet | An agent that writes your Buffer posts'
const DESCRIPTION =
  'Dispatchlet finds new stories on your topic, skips what you’ve already posted, and writes your Buffer posts. Daily or weekly. First 10 runs free.'
/** The share image, versioned so X and LinkedIn fetch it again when it is redrawn. */
const OG_IMAGE = `${SITE_URL}og.png?v=5`
const SOURCE_URL = 'https://github.com/barrymichaeldoyle/dispatchlet'

export const Route = createFileRoute('/')({
  component: Home,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: 'description', content: DESCRIPTION },
      { name: 'robots', content: 'index, follow' },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Dispatchlet' },
      { property: 'og:title', content: TITLE },
      { property: 'og:description', content: DESCRIPTION },
      { property: 'og:url', content: SITE_URL },
      { property: 'og:image', content: OG_IMAGE },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      {
        property: 'og:image:alt',
        content:
          'Dispatchlet: fresh posts on your topic, researched and written for you. One run’s stories, found, skipped, written and waiting in Buffer, beside its Buffer Commit Award.',
      },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:site', content: '@barrymdoyle' },
      { name: 'twitter:creator', content: '@barrymdoyle' },
      { name: 'twitter:title', content: TITLE },
      { name: 'twitter:description', content: DESCRIPTION },
      { name: 'twitter:image', content: OG_IMAGE },
      {
        name: 'twitter:image:alt',
        content:
          'Dispatchlet: fresh posts on your topic, researched and written for you. One run’s stories, found, skipped, written and waiting in Buffer, beside its Buffer Commit Award.',
      },
    ],
    links: [{ rel: 'canonical', href: SITE_URL }],
    scripts: [
      {
        type: 'application/ld+json',
        children: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebSite',
              name: 'Dispatchlet',
              url: SITE_URL,
              description: DESCRIPTION,
              inLanguage: 'en',
            },
            {
              '@type': 'SoftwareApplication',
              name: 'Dispatchlet',
              url: SITE_URL,
              description: DESCRIPTION,
              applicationCategory: 'BusinessApplication',
              operatingSystem: 'Web',
              image: OG_IMAGE,
              offers: [
                {
                  '@type': 'Offer',
                  name: 'Try it',
                  price: '0',
                  priceCurrency: 'USD',
                  description: 'First 10 runs free, no card needed.',
                },
                {
                  '@type': 'Offer',
                  name: 'Monthly plan',
                  price: '12',
                  priceCurrency: 'USD',
                  description:
                    '60 runs a month with the AI included, plus Instagram headline cards.',
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price: '12',
                    priceCurrency: 'USD',
                    unitCode: 'MON',
                    referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MON' },
                  },
                },
                {
                  '@type': 'Offer',
                  name: 'Yearly plan',
                  price: '120',
                  priceCurrency: 'USD',
                  description: 'The monthly plan, paid yearly.',
                  priceSpecification: {
                    '@type': 'UnitPriceSpecification',
                    price: '120',
                    priceCurrency: 'USD',
                    unitCode: 'ANN',
                    referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'ANN' },
                  },
                },
              ],
              author: {
                '@type': 'Person',
                name: 'Barry Michael Doyle',
                url: BUILD_LOG_URL,
                sameAs: [BUILD_LOG_URL, 'https://github.com/barrymichaeldoyle'],
              },
            },
          ],
        }),
      },
    ],
  }),
})

const BUILD_LOG_URL = 'https://x.com/barrymdoyle'
const GRANDPRIXPICKS_X_URL = 'https://x.com/GrandPrixPicks'

/** A real post Dispatchlet wrote and sent for GrandPrixPicks, word for word from Buffer. */
const GRANDPRIXPICKS_POST =
  '1926: Maria Teresa de Filippis is born in Naples. In 1958 she became the first woman to compete in an F1 championship race, finishing 10th at the Belgian Grand Prix. Born 100 years ago today.\n\nhttps://en.wikipedia.org/wiki/Maria_Teresa_de_Filippis'
const COMMITS_URL = 'https://github.com/barrymichaeldoyle/dispatchlet/commits/main'

const noop = () => () => {}

/** True after hydration only, so the server and the first client render agree. */
function useIsClient(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
}

function useLanding(): { mounted: boolean } {
  const mounted = useIsClient()
  useEffect(() => {
    track('landing_viewed')
  }, [])
  return { mounted }
}

/** True once the hero's start button has scrolled up out of view, so the header can offer it. */
function usePastHeroStart(): boolean {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const start = document.getElementById('start')
    if (!start) return
    const observer = new IntersectionObserver(([entry]) => {
      setPast(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(start)
    return () => observer.disconnect()
  }, [])
  return past
}

function Home() {
  const { mounted } = useLanding()
  const pastStart = usePastHeroStart()
  const demo = useRef<ExampleRunHandle>(null)
  const playDemo = (event: MouseEvent<HTMLElement>) => {
    if (!demo.current) return
    event.preventDefault()
    demo.current.play(event.currentTarget)
  }
  // `/?demo` (linked from the app's launch-list screen) opens straight into the demo.
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('demo')) return
    url.searchParams.delete('demo')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
    const opener = document.querySelector<HTMLElement>('.flow-launch-action')
    if (demo.current && opener) demo.current.play(opener)
  }, [])

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <InviteBanner />
      <SiteHeader home start={pastStart} />

      <main id="main-content" tabIndex={-1} className="landing-main">
        <section className="landing-hero" aria-labelledby="product-title">
          <div className="landing-hero-top">
            <div className="landing-message">
              <CommitAward />
              <h1 id="product-title">Fresh posts on your topic, researched and written for you.</h1>
            </div>
            <p className="landing-description">
              <BrandText>
                Dispatchlet finds new stories, skips anything you’ve already posted, and writes a
                post for each channel.
              </BrandText>{' '}
              <span className="landing-copy-next">
                <BrandText>
                  They land in Buffer as drafts for you to approve, or it schedules them once you
                  trust it.
                </BrandText>
              </span>
            </p>
            <div className="landing-act">
              <div className="landing-actions">
                <a
                  href="/app?signin"
                  id="start"
                  className="landing-start"
                  data-enhanced={mounted ? 'true' : undefined}
                >
                  <BufferMark size={16} />
                  Continue with Buffer
                </a>
                <a
                  href="#run"
                  className="landing-demo-link"
                  onClick={playDemo}
                  aria-haspopup={mounted ? 'dialog' : undefined}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 3 15 9-15 9Z" fill="currentColor" />
                  </svg>
                  Watch the demo
                </a>
              </div>
              <p className="landing-notice">
                First 10 runs free, no card needed.{' '}
                <span className="landing-copy-next">
                  Then $12 a month, or about $0.07 a run with your own Anthropic key.{' '}
                  <a href="#pricing">Pricing</a>
                </span>
              </p>
              <p className="landing-notice">
                New accounts get a few product-update emails a year.{' '}
                <span className="landing-copy-next">Turn them off any time.</span>
              </p>
            </div>
          </div>
          <HeroBoard />
        </section>

        <ExampleRun ref={demo} />
        <RunSteps />

        <section className="landing-origin" aria-labelledby="compare-title">
          <h2 id="compare-title">Why not a feed tool or a chatbot?</h2>
          <ul className="landing-compare">
            <li>
              <strong>Feed-to-Buffer tools</strong> post every item in a feed, repeats and weak
              stories included.
            </li>
            <li>
              <strong>AI writing tools</strong> can write the post, but you still have to find the
              story and check you haven’t shared it already.
            </li>
            <li>
              <strong>
                <BrandText>Dispatchlet</BrandText>
              </strong>{' '}
              does the research, checks what you’ve already posted, writes only what’s new, and
              posts less on a slow day.
            </li>
          </ul>
        </section>

        <section className="landing-origin" id="developers" aria-labelledby="tools-title">
          <h2 id="tools-title">Works with Claude and your other tools</h2>
          <div>
            <p>
              Anything you can do in Dispatchlet, you can do from somewhere else.{' '}
              <span className="landing-copy-next">
                Connect it to claude.ai or Claude Code and ask what it posted this week, or tell it
                to approve a draft.
              </span>{' '}
              <span className="landing-copy-next">
                Buffer’s own connector works in the same chat, so it can check your queue too.
              </span>
            </p>
            <figure className="landing-chat" aria-label="An example conversation with Claude">
              <p data-who="you">
                <span>You</span>What did Northside Cycles post this week?
              </p>
              <p data-who="claude">
                <span>Claude</span>Ten posts about five stories, each on X and LinkedIn. Its second
                run skipped two stories it had already posted.
              </p>
              <p data-who="you">
                <span>You</span>Skip pro race results from now on.
              </p>
              <p data-who="claude">
                <span>Claude</span>Added to its Skip rules. The next run will leave them out.
              </p>
            </figure>
            <ul className="landing-tools">
              <li>
                <a href="/docs/mcp">An MCP server</a> for claude.ai, Claude Code, Cursor and other
                assistants.
              </li>
              <li>
                <a href="/docs/api">An API</a> with personal tokens, for scripts and no-code tools.
              </li>
              <li>
                <a href="/docs/webhooks">Webhooks</a> when a run finishes, a draft is approved or
                Buffer publishes a post.
              </li>
              <li>
                <a href="/docs/hooks">A URL that starts a run</a>, so a GitHub release can become a
                post.
              </li>
            </ul>
          </div>
        </section>

        <section className="landing-origin" aria-labelledby="origin-title">
          <h2 id="origin-title">Why I built it</h2>
          <div>
            <p>
              I run <a href="https://grandprixpicks.com">GrandPrixPicks</a>, an F1 predictions game.
              Keeping its X account current meant the same research again and again: checking what
              had happened, whether we’d already posted it, and whether it was worth a post at all.
              So I wrote a script to do it for me.
            </p>
            <p>
              <BrandText>
                Dispatchlet is that script, rebuilt for Buffer Commit, Buffer’s first contest for
                apps built on its API, so anyone with a Buffer account can set it up with a few
                questions. In December Buffer named it one of 16 Commit Award winners. It now posts
                for GrandPrixPicks too.
              </BrandText>
            </p>
            <figure className="landing-real-post flow-writing">
              <PostPreview
                channel="X"
                // X counts every link as 23 characters, whatever its length.
                length={GRANDPRIXPICKS_POST.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length}
                author={{ name: 'GrandPrixPicks', handle: '@GrandPrixPicks', initials: 'GP' }}
              >
                {GRANDPRIXPICKS_POST}
              </PostPreview>
              <figcaption>
                <BrandText>
                  A real post: researched, written and sent through Buffer by Dispatchlet on 11
                  November 2026, the centenary of her birth.
                </BrandText>{' '}
                <a href={GRANDPRIXPICKS_X_URL}>See it on X</a>
              </figcaption>
            </figure>
            <p className="landing-commit-links">
              <a href={COMMIT_AWARD_URL}>Read Buffer’s announcement</a>
              <a href={COMMITS_URL}>See every commit</a>
              <a href={SOURCE_URL}>Read the source</a>
            </p>
            <p className="landing-origin-name">Barry Michael Doyle</p>
          </div>
        </section>

        <section className="landing-pricing" id="pricing" aria-labelledby="pricing-title">
          <h2 id="pricing-title">Pricing</h2>
          <div className="landing-plans">
            <div className="landing-plan">
              <h3 className="landing-price">
                Free <span>for 10 runs</span>
              </h3>
              <p>
                Your first 10 runs and 3 dry runs, with no card.{' '}
                <span className="landing-copy-next">
                  Design and preview Instagram cards free; posting them comes with the plan.
                </span>
              </p>
            </div>
            <div className="landing-plan" data-featured="true">
              <h3 className="landing-price">
                $12 <span>a month</span>
              </h3>
              <p>
                Or $120 a year.{' '}
                <span className="landing-copy-next">
                  60 runs and 10 dry runs a month, with the AI included, and headline cards for
                  Instagram.
                </span>
              </p>
            </div>
            <div className="landing-plan">
              <h3 className="landing-price">
                ~$0.07 <span>a run, with your own key</span>
              </h3>
              <p>
                Add an Anthropic API key and pay Anthropic directly for what your runs use, with no
                limit on runs.{' '}
                <span className="landing-copy-next">About $2 a month if it runs daily.</span>{' '}
                <span className="landing-copy-next">
                  Instagram cards still need the plan.{' '}
                  <a href="/blog/cost-per-run">What a run costs</a>
                </span>
              </p>
            </div>
          </div>
          <p className="landing-pricing-note">
            Start free, then subscribe or add a key in settings.{' '}
            <span className="landing-copy-next">Cancel any time.</span>
          </p>
        </section>

        <section className="landing-questions" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions before you start</h2>
          <div>
            <details>
              <summary>Can I review posts before they go out?</summary>
              <p>
                <BrandText>
                  Yes. By default every post is saved as a draft in Buffer for you to approve, and a
                  dry run shows what it would post without sending anything.
                </BrandText>{' '}
                <span className="landing-copy-next">
                  <BrandText>
                    Switch to automatic scheduling when you trust it. You set the sources, voice and
                    rules, and can see what the agent researched and why it kept or skipped a story.
                  </BrandText>
                </span>
              </p>
            </details>
            <details>
              <summary>What does it cost?</summary>
              <p>
                Your first 10 runs are free, with no card.{' '}
                <span className="landing-copy-next">
                  After that, subscribe for $12 a month ($120 a year), which covers 60 runs a month
                  and the AI they use.
                </span>{' '}
                <span className="landing-copy-next">
                  Or add your own Anthropic API key: Anthropic makes Claude, the AI that does the
                  research and writing, so you pay them directly, about $0.07 a run.{' '}
                  <a href="/blog/cost-per-run">See what a run’s cost is made of.</a>
                </span>
              </p>
            </details>
            <details>
              <summary>Will the posts sound like AI wrote them?</summary>
              <p>
                Each post follows the voice in your playbook, such as “warm and factual, no hype”,
                and links the story it came from.{' '}
                <span className="landing-copy-next">
                  Change the voice whenever you like, and keep posts as drafts until you’re happy
                  with them.
                </span>
              </p>
            </details>
            <details>
              <summary>What if there isn’t enough news?</summary>
              <p>
                It posts less. If only one story is new and worth sharing, you get one. It never
                pads a quiet day with repeats or weak stories.
              </p>
            </details>
            <details>
              <summary>Do I need a Buffer account?</summary>
              <p>
                <BrandText>
                  Yes. You sign in with Buffer, so there is no separate account to create, and posts
                  go straight to the channels you already have connected there.
                </BrandText>
              </p>
            </details>
            <details>
              <summary>Does it get better over time?</summary>
              <p>
                <BrandText>
                  Yes. Once a few posts have gone out, it reads how each did in Buffer and writes
                  more like the ones your audience liked.
                </BrandText>{' '}
                <span className="landing-copy-next">
                  <BrandText>
                    Skip a story and say why, and it can turn that into a rule for future runs. Good
                    stories it didn’t post can go to your Buffer Ideas board, so you can use them
                    later.
                  </BrandText>
                </span>
              </p>
            </details>
            <details>
              <summary>Which channels does it support?</summary>
              <p>
                <BrandText>
                  X, LinkedIn, Threads, Bluesky, Mastodon, Facebook Pages and Instagram business
                  accounts, through your Buffer account.
                </BrandText>{' '}
                <span className="landing-copy-next">
                  <BrandText>
                    On Instagram each post is a headline card, which needs the paid plan. TikTok is
                    not supported yet.
                  </BrandText>
                </span>
              </p>
            </details>
            <details>
              <summary>How is my data handled?</summary>
              <p>
                <BrandText>
                  Posts are labelled AI-assisted in Buffer. Your Buffer tokens are encrypted and
                  deleted when you disconnect.
                </BrandText>
              </p>
              <p>
                The app emails you about your runs, and you choose which run emails you get in
                settings. The <a href="/privacy">privacy policy</a> lists everything that is
                collected and who handles it.
              </p>
            </details>
          </div>
        </section>

        <section className="landing-closing" aria-labelledby="closing-title">
          <h2 id="closing-title">Try it on your own topic.</h2>
          <p>
            Answer a few questions, try a dry run or go straight to a real one.{' '}
            <span className="landing-copy-next">Your first 10 runs are free.</span>
          </p>
          <p className="landing-closing-note">
            New accounts get a few product-update emails a year.{' '}
            <span className="landing-copy-next">Turn them off any time.</span>
          </p>
          <div className="landing-closing-actions">
            <a href="/app?signin" className="landing-closing-start">
              <span aria-hidden="true" className="landing-closing-icon">
                <BufferMark size={18} />
              </span>
              Continue with Buffer
            </a>
            <button type="button" className="landing-closing-demo" onClick={playDemo}>
              Watch the demo first
            </button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
