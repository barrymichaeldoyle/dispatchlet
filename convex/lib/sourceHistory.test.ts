import { describe, expect, it } from 'vitest'
import { briefFromPlaybook, researchUserMessage, allowedDomains } from './ai/research'
import type { Playbook } from './playbook'
import { looksLikeArticle, openedPages, sourceHistory, type PastRun } from './sourceHistory'

const source = (url: string, priority: 'high' | 'normal' = 'normal') => ({
  label: url,
  url,
  note: '',
  priority,
})
const run = (opened: string[], more: Partial<PastRun> & { failed?: string[] } = {}): PastRun => ({
  samePlaybook: more.samePlaybook ?? true,
  finished: more.finished ?? true,
  stories: more.stories ?? [],
  opened: [
    ...opened.map((url) => ({ url, failed: false })),
    ...(more.failed ?? []).map((url) => ({ url, failed: true })),
  ],
})
const e = (input: string, error: string | null = null) => ({
  tool: 'web_fetch' as const,
  input,
  error,
})
const ARTICLE = 'https://a.com/news/merida-confirms-new-bike'

describe('openedPages', () => {
  it('keeps pages that opened or would not load, and drops the model’s own slips', () => {
    expect(
      openedPages([
        e('https://www.a.com/news/'),
        e('https://b.com/tech', 'url_not_accessible'),
        e('https://c.com', 'max_uses_exceeded'),
        e('https://d.com', 'url_not_in_prior_context'),
        { tool: 'web_search', input: 'new bikes', error: null },
      ]),
    ).toEqual([
      { url: 'https://a.com/news', failed: false },
      { url: 'https://b.com/tech', failed: true },
    ])
  })
})

describe('looksLikeArticle', () => {
  it('tells a headline from a listing page', () => {
    expect(looksLikeArticle(ARTICLE)).toBe(true)
    expect(looksLikeArticle('https://a.com/story/1234567')).toBe(true)
    for (const listing of ['https://a.com', 'https://a.com/tech-news', 'https://a.com/tag/tech'])
      expect(looksLikeArticle(listing)).toBe(false)
  })
})

describe('sourceHistory', () => {
  it('skips a source only while its last two tries failed', () => {
    const url = 'https://b.com/tech'
    const failing = (...runs: PastRun[]) => sourceHistory([source(url, 'high')], runs).failing
    expect(failing(run([], { failed: [url] }))).toEqual([])
    expect(failing(run([], { failed: [url] }), run([]), run([], { failed: [url] }))).toEqual([url])
    expect(failing(run([url]), run([], { failed: [url] }), run([], { failed: [url] }))).toEqual([])
  })

  it('takes turns through the ordinary sources, longest unread first', () => {
    const [a, b, c, d] = ['https://a.com', 'https://b.com', 'https://c.com', 'https://d.com'] as [
      string,
      string,
      string,
      string,
    ]
    const sources = [source(a, 'high'), source(b), source(c), source(d)]
    expect(sourceHistory(sources, []).due).toEqual([b, c])
    expect(sourceHistory(sources, [run([a, b, c])]).due).toEqual([d, b])
    expect(sourceHistory(sources, [run([d, b]), run([c])]).due).toEqual([c, b])
  })

  it('passes over articles read or rejected before, but not listings or sources', () => {
    const rejected = 'https://c.com/weak-story-here'
    const runs = [
      run([ARTICLE, 'https://a.com/tag/tech', 'https://a.com/all-the-news']),
      run([ARTICLE], { stories: [{ url: rejected, decision: 'skipped_quality' }] }),
    ]
    expect(sourceHistory([source('https://www.a.com/all-the-news')], runs).passedOver).toEqual([
      ARTICLE,
      rejected,
    ])
  })

  it.each(['kept', 'dry', 'skipped_limit'])('leaves a %s story open to later runs', (decision) => {
    expect(
      sourceHistory([], [run([ARTICLE], { stories: [{ url: ARTICLE, decision }] }), run([ARTICLE])])
        .passedOver,
    ).toEqual([])
  })

  it('forgets what was passed over under another playbook, or by a run that broke', () => {
    const runs = [run([ARTICLE], { samePlaybook: false }), run([ARTICLE], { finished: false })]
    expect(sourceHistory([], runs).passedOver).toEqual([])
  })
})

describe('the brief', () => {
  const playbook: Playbook = {
    name: 'Bikes',
    about: 'Bikes.',
    sources: [
      source('https://a.com/news', 'high'),
      source('https://b.com/tech', 'high'),
      source('https://c.com/'),
    ],
    searchQueries: [],
    freshnessHours: 48,
    include: [],
    exclude: [],
    formats: [],
    voice: { tone: '', notes: '', avoidSaying: [], emoji: 'none', hashtags: 'none' },
  }
  const settings = { onlyTheseSources: true, maxPostsPerRun: 1 }

  it('marks due sources, searches a failing one instead, and lists what was passed over', () => {
    const brief = briefFromPlaybook(playbook, settings, {
      failing: ['https://b.com/tech'],
      due: ['https://c.com/'],
    })
    const text = researchUserMessage(brief, {
      now: new Date('2026-12-17T08:00:00Z'),
      timezone: 'UTC',
      covered: [],
      passedOver: [ARTICLE],
    })
    expect(text).toContain('https://a.com/news [open first]')
    expect(text).toContain('https://c.com/ [due]')
    expect(text).toContain('search site:b.com instead')
    expect(text).not.toContain('b.com/tech')
    expect(text).toContain(`do not open or return these again:\n- ${ARTICLE}`)
    // The run still searches the site, so it takes its allowed sites from the whole playbook.
    expect(allowedDomains(briefFromPlaybook(playbook, settings))).toContain('b.com')
  })
})
