import { describe, expect, it } from 'vitest'
import {
  cardBrief,
  checkPost,
  creditedOutlets,
  limitFor,
  linkMode,
  nameMatchesHost,
  overBy,
  provenPosts,
  trimToFit,
  withLink,
  withoutLink,
  writeUserMessage,
  type TargetChannel,
} from './write'
import type { Playbook } from '../playbook'
import { DEFAULT_CARD_DESIGN } from '../cardDesign'

const playbook: Playbook = {
  name: 'T',
  about: 'A.',
  sources: [],
  searchQueries: [],
  freshnessHours: 48,
  include: [],
  exclude: [],
  voice: { tone: 'Dry.', notes: '', avoidSaying: [], emoji: 'none', hashtags: 'none' },
  formats: [
    { service: 'twitter', style: 'Short.', maxLength: 240, thread: true, linkBack: null },
    {
      service: 'linkedin',
      style: 'Longer.',
      maxLength: null,
      thread: false,
      linkBack: 'the article',
    },
  ],
}
const x: TargetChannel = {
  channelId: 'c1',
  service: 'twitter',
  name: 'GrandPrixPicks',
  maxLength: null,
}
const premiumX: TargetChannel = { ...x, maxLength: 25_000 }
const li: TargetChannel = { channelId: 'c2', service: 'linkedin', name: 'Barry', maxLength: null }
const urls = new Set(['https://a.com/1'])
const base = {
  storyUrl: 'https://a.com/1',
  channelId: 'c1',
  text: 'ok',
  thread: null,
  linkAttachment: null,
}

describe('post limits', () => {
  it('takes the tighter of the service, the channel and the playbook', () => {
    expect(limitFor(x, playbook)).toBe(240)
    expect(limitFor(premiumX, playbook)).toBe(240)
    expect(limitFor(li, playbook)).toBe(3000)
    expect(limitFor({ ...li, maxLength: 1500 }, playbook)).toBe(1500)
  })
  it('rejects long posts, stray stories, forbidden threads and hashtags', () => {
    expect(checkPost({ ...base, text: 'x'.repeat(241) }, x, playbook, urls)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('241 characters'),
    })
    expect(checkPost({ ...base, storyUrl: 'https://b.com' }, x, playbook, urls).ok).toBe(false)
    expect(
      checkPost({ ...base, channelId: 'c2', thread: ['more'] }, li, playbook, urls),
    ).toMatchObject({ ok: false, reason: 'Threads are not allowed on Barry.' })
    expect(checkPost({ ...base, text: 'news #f1' }, x, playbook, urls).ok).toBe(false)
    expect(checkPost({ ...base, thread: ['part two'] }, x, playbook, urls).ok).toBe(true)
  })
  it('drops a link card on channels without one instead of failing the post', () => {
    const result = checkPost(
      { ...base, linkAttachment: { url: 'u', title: 't', description: 'd' } },
      x,
      playbook,
      urls,
    )
    expect(result.ok && result.post.linkAttachment).toBeNull()
  })
  it('counts a link on X as 23 characters, as X does', () => {
    const url = `https://a.com/1/${'long-slug-'.repeat(10)}`
    const post = { ...base, storyUrl: url, text: `${'x'.repeat(190)}\n\n${url}` }
    expect(checkPost(post, x, playbook, new Set([url])).ok).toBe(true)
  })
  it('rejects any link but the story’s, and pins the card to the story', () => {
    expect(
      checkPost({ ...base, text: 'ok https://evil.example/x' }, x, playbook, urls),
    ).toMatchObject({ ok: false, reason: expect.stringContaining('evil.example') })
    expect(checkPost({ ...base, text: 'ok\n\nhttps://a.com/1' }, x, playbook, urls).ok).toBe(true)
    const card = checkPost(
      {
        ...base,
        channelId: 'c2',
        linkAttachment: { url: 'https://evil.example', title: 't', description: 'd' },
      },
      li,
      playbook,
      urls,
    )
    expect(card.ok && card.post.linkAttachment?.url).toBe('https://a.com/1')
  })
  it('leaves Instagram captions without a link, since links do not work there', () => {
    const ig: TargetChannel = {
      channelId: 'c3',
      service: 'instagram',
      name: 'GPP',
      maxLength: null,
    }
    const result = checkPost(
      { ...base, channelId: 'c3', text: 'Pole for Verstappen. Via The Race.\n\nhttps://a.com/1' },
      ig,
      playbook,
      urls,
    )
    expect(result.ok && result.post.text).toBe('Pole for Verstappen. Via The Race.')
    expect(withLink({ ...base, channelId: 'c3', text: 'Caption' }, ig).text).toBe('Caption')
  })
  it('still checks hashtags when it drops a card', () => {
    const result = checkPost(
      { ...base, text: 'news #f1', linkAttachment: { url: 'u', title: 't', description: 'd' } },
      x,
      playbook,
      urls,
    )
    expect(result.ok).toBe(false)
  })
  it('tells the writer each channel’s limit and card support', () => {
    const text = writeUserMessage(playbook, [], [x, li])
    expect(text).toContain(
      'channelId c1: X (GrandPrixPicks). Your text may be 215 characters at most; aim for 161. Threads allowed. No link card',
    )
    expect(text).toContain(
      'channelId c2: LinkedIn (Barry). Your text may be 3000 characters at most; aim for 2250. No threads. Shows a link card. Style: Longer. Link: the article',
    )
  })
})

describe('X link counting', () => {
  it('counts a URL as 23 characters on X and at full length elsewhere', async () => {
    const { measuredLength } = await import('./write')
    const text = `Antonelli wins. https://formula1.com/en/latest/article/a-very-long-slug-that-goes-on-and-on.6kmBQv9FNTW7LzkDj8S34j`
    expect(measuredLength(text, 'twitter')).toBe(16 + 23)
    expect(measuredLength(text, 'linkedin')).toBe([...text].length)
  })
})

describe('the link the system adds', () => {
  const post = {
    storyUrl: 'https://a.com/1',
    channelId: 'c1',
    text: 'News.',
    thread: null,
    linkAttachment: null,
  }
  it('goes after the text on X and nowhere on LinkedIn, and comes off again for a rewrite', () => {
    const linked = withLink(post, x)
    expect(linked.text).toBe('News.\n\nhttps://a.com/1')
    expect(withLink(post, li).text).toBe('News.')
    expect(withLink(linked, x).text).toBe(linked.text)
    expect(withoutLink(linked).text).toBe('News.')
  })
  it('goes on the last part of a thread', () => {
    expect(withLink({ ...post, thread: ['Two.'] }, x).thread).toEqual(['Two.\n\nhttps://a.com/1'])
  })
  it('says how far over a post is', () => {
    expect(overBy({ ...post, text: 'x'.repeat(250) }, x, playbook)).toBe(10)
    expect(overBy(post, x, playbook)).toBe(0)
  })
})

describe('crediting the outlet of the link', () => {
  it('finds the outlets a post credits', () => {
    expect(creditedOutlets('Antonelli leads by 123 points, per Reuters.')).toEqual(['Reuters'])
    expect(creditedOutlets('The Race reports the deal runs to 2029.')).toEqual(['The Race'])
    expect(creditedOutlets('According to BBC Sport, the race moves.')).toEqual(['BBC Sport'])
    expect(creditedOutlets('Mercedes said nothing about it.')).toEqual([])
    expect(creditedOutlets('Cadillac confirmed the extension.')).toEqual([])
    expect(creditedOutlets('The FIA named AWS, per Autosport. Work goes on.')).toEqual([
      'Autosport',
    ])
    expect(creditedOutlets('The FIA named AWS, per Motorsport.com.')).toEqual(['Motorsport.com'])
    expect(creditedOutlets('Perez extended, per formula1.com.')).toEqual(['formula1.com'])
    expect(creditedOutlets('He told Reuters the car is quick.')).toEqual(['Reuters'])
    expect(creditedOutlets('As reported by The Athletic, the deal is done.')).toEqual([
      'The Athletic',
    ])
    expect(creditedOutlets('Autosport has learned the deal is done.')).toEqual(['Autosport'])
  })

  it('matches a name to its site', () => {
    expect(nameMatchesHost('Al Jazeera', 'aljazeera.com')).toBe(true)
    expect(nameMatchesHost('The Race', 'the-race.com')).toBe(true)
    expect(nameMatchesHost('BBC Sport', 'bbc.co.uk')).toBe(true)
    expect(nameMatchesHost('PlanetF1', 'planetf1.com')).toBe(true)
    expect(nameMatchesHost('F1', 'formula1.com')).toBe(true)
    expect(nameMatchesHost('Formula 1', 'formula1.com')).toBe(true)
    expect(nameMatchesHost('Autosport', 'autosport.com')).toBe(true)
    expect(nameMatchesHost('Reuters', 'aljazeera.com')).toBe(false)
    expect(nameMatchesHost('Motorsport.com', 'motorsport.com')).toBe(true)
  })

  it('sends back a post that credits an outlet other than its link', () => {
    const channel = { channelId: 'c1', service: 'twitter' as const, name: 'GPP', maxLength: null }
    const credited = {
      name: 'F1',
      about: '',
      sources: [],
      searchQueries: [],
      freshnessHours: 24,
      include: [],
      exclude: [],
      voice: {
        tone: '',
        notes: '',
        avoidSaying: [],
        emoji: 'none' as const,
        hashtags: 'none' as const,
      },
      formats: [],
    }
    const url = 'https://aljazeera.com/sports/2026/10/26/antonelli-wins'
    const post = (text: string) => ({
      storyUrl: url,
      channelId: 'c1',
      text,
      thread: null,
      linkAttachment: null,
    })
    const wrong = checkPost(
      post('Antonelli won the US GP, per Reuters.'),
      channel,
      credited,
      new Set([url]),
    )
    expect(wrong.ok).toBe(false)
    if (!wrong.ok)
      expect(wrong.reason).toBe(
        'It credits Reuters but the link is to aljazeera.com. Credit the outlet of the link.',
      )
    expect(
      checkPost(post('Antonelli won the US GP, per Al Jazeera.'), channel, credited, new Set([url]))
        .ok,
    ).toBe(true)
    expect(
      checkPost(
        post('Al Jazeera, citing Reuters, says Antonelli won.'),
        channel,
        credited,
        new Set([url]),
      ).ok,
    ).toBe(true)
    expect(
      checkPost(post('Antonelli won the US GP from pole.'), channel, credited, new Set([url])).ok,
    ).toBe(true)
    const ok = (text: string) => checkPost(post(text), channel, credited, new Set([url])).ok
    expect(ok('Antonelli won, citing Reuters.')).toBe(false)
    expect(ok('Antonelli won, per aljazeera.com.')).toBe(true)
    expect(ok('He told Reuters he was happy.')).toBe(false)
  })
})

/** A sent post with its numbers, as the metrics poll stores them. */
const post = (text: string, metrics: { type: string; value: number }[]) => ({
  service: 'twitter',
  text,
  metrics: metrics.map((m) => ({ ...m, unit: 'count' })),
})

describe('learning from posts that did well', () => {
  it('ranks by interactions, breaks ties on views, and needs three posts with numbers', () => {
    const posts = [
      post('quiet', [{ type: 'impressions', value: 900 }]),
      post('liked', [
        { type: 'likes', value: 12 },
        { type: 'impressions', value: 300 },
        { type: 'engagement_rate', value: 4 },
      ]),
      post('shared', [
        { type: 'reposts', value: 5 },
        { type: 'likes', value: 7 },
        { type: 'impressions', value: 500 },
      ]),
      post('no numbers', []),
    ]
    expect(provenPosts(posts).map((p) => p.text)).toEqual(['shared', 'liked', 'quiet'])
    expect(provenPosts(posts)[1]).toMatchObject({ engagements: 12, views: 300 })
    expect(provenPosts(posts.slice(1))).toEqual([])
  })

  it("counts only people acting, in Buffer's normalized metric names", () => {
    const [p] = provenPosts(
      [
        {
          service: 'linkedin',
          text: 'video',
          metrics: [
            { type: 'reactions', value: 4, unit: 'count' },
            { type: 'comments', value: 2, unit: 'count' },
            { type: 'reposts', value: 1, unit: 'count' },
            { type: 'impressions', value: 100, unit: 'count' },
            { type: 'views', value: 60, unit: 'count' },
            { type: 'viewers', value: 50, unit: 'count' },
            { type: 'reach', value: 80, unit: 'count' },
            { type: 'totalTimeWatched', value: 900, unit: 'count' },
            { type: 'averageTimeWatched', value: 15, unit: 'count' },
            { type: 'engagementRate', value: 7, unit: 'percentage' },
          ],
        },
      ],
      { min: 1 },
    )
    expect(p).toMatchObject({ engagements: 7, views: 160 })
  })

  it('shows them to the writer as examples, not as stories', () => {
    const text = writeUserMessage(
      playbook,
      [],
      [x],
      [{ service: 'twitter', text: 'Line one\nline two', engagements: 12, views: 300 }],
    )
    expect(text).toContain('did well with its audience')
    expect(text).toContain('Do not copy them')
    expect(text).toContain('- X, 12 interactions, 300 views: "Line one line two"')
    expect(writeUserMessage(playbook, [], [x])).not.toContain('did well')
  })
})

const draftOf = (text: string) => ({
  storyUrl: 'https://a.com/1',
  channelId: 'c1',
  text,
  thread: null,
  linkAttachment: null,
})
const sentence = (n: number) => `${'word '.repeat(n).trim()}.`

describe('trimToFit', () => {
  it('drops the last sentence until the post fits, then adds the link back', () => {
    const long = `${sentence(20)} ${sentence(10)} ${sentence(10)}`
    const cut = trimToFit(withLink(draftOf(long), x), x, playbook)
    expect(cut?.text).toBe(`${sentence(20)} ${sentence(10)}\n\nhttps://a.com/1`)
  })

  it('gives up when the cut would lose most of the post, or one sentence is too long', () => {
    expect(trimToFit(draftOf(`${sentence(10)} ${sentence(40)}`), x, playbook)).toBeNull()
    expect(trimToFit(draftOf(sentence(60)), x, playbook)).toBeNull()
  })

  it('leaves threads to the writer', () => {
    expect(trimToFit({ ...draftOf(sentence(60)), thread: ['more'] }, x, playbook)).toBeNull()
  })
})

describe('what the writer is told about cards', () => {
  it('asks for fact slides only when the design makes carousels', () => {
    expect(cardBrief(DEFAULT_CARD_DESIGN).join('\n')).toContain('- facts: null.')
    const carousel = cardBrief({ ...DEFAULT_CARD_DESIGN, carousel: true }).join('\n')
    expect(carousel).toContain('the card is a carousel')
    expect(carousel).not.toContain('- facts: null.')
  })
})

describe('a headline card on a text network', () => {
  const carded: TargetChannel = { ...li, card: true }
  const linked = {
    storyUrl: 'https://a.com/1',
    channelId: 'c2',
    text: 'News.',
    thread: null,
    linkAttachment: { url: 'https://a.com/1', title: 'T', description: 'D' },
  }
  it('takes the link card’s place, so the link goes after the text', () => {
    expect(linkMode(li)).toBe('card')
    expect(linkMode(carded)).toBe('text')
    expect(linkMode({ service: 'instagram', card: true })).toBe('none')
    expect(withLink(linked, carded).text).toBe('News.\n\nhttps://a.com/1')
    const checked = checkPost(linked, carded, playbook, urls)
    expect(checked.post.linkAttachment).toBeNull()
  })
  it('tells the writer, and asks for the card', () => {
    const text = writeUserMessage(playbook, [], [carded], [], undefined, DEFAULT_CARD_DESIGN)
    expect(text).toContain(
      'Posted with an image of the headline, so no link card; the link is added after your text.',
    )
    expect(text).toContain('Headline cards:')
    expect(writeUserMessage(playbook, [], [li], [], undefined, DEFAULT_CARD_DESIGN)).not.toContain(
      'Headline cards:',
    )
  })
})
