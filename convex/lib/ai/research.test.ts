import { describe, expect, it } from 'vitest'
import { FIXTURES } from '../../evals/setupAnswers'
import {
  allowedDomains,
  briefFromSetup,
  freshnessFor,
  lookbackHours,
  redate,
  researchTools,
  researchUserMessage,
} from './research'
import { hostOf, SetupAnswers } from './setup'

const f1 = FIXTURES[0]!.answers
const rust = FIXTURES[4]!.answers

describe('the research brief from the setup answers', () => {
  it('accepts every fixture as valid setup answers', () => {
    for (const fixture of FIXTURES)
      expect(SetupAnswers.safeParse(fixture.answers).success).toBe(true)
  })

  it('turns "anything to avoid" into exclude rules, one per phrase', () => {
    expect(briefFromSetup(f1).exclude).toEqual(['Rumours without a named source', 'betting'])
    expect(briefFromSetup(FIXTURES[9]!.answers).exclude).toEqual([])
  })

  it('looks two days back for daily runs and a week and a day for weekly ones', () => {
    expect(freshnessFor('daily')).toBe(48)
    expect(freshnessFor('weekly')).toBe(192)
    expect(briefFromSetup(rust).freshnessHours).toBe(192)
  })

  it('asks for at most the number of stories the user chose', () => {
    expect(briefFromSetup(FIXTURES[8]!.answers).maxCandidates).toBe(1)
  })
})

describe('allowed domains', () => {
  it('restricts the web tools only when the user ticked "only these sources"', () => {
    expect(allowedDomains(briefFromSetup(f1))).toBeUndefined()
    expect(allowedDomains(briefFromSetup(rust))).toEqual(['github.com', 'blog.rust-lang.org'])
  })

  it('reads hosts out of URLs, paths and bare names, and drops what is not a host', () => {
    expect(hostOf('https://www.positive.news/feed')).toBe('positive.news')
    expect(hostOf('bbc.co.uk/sport')).toBe('bbc.co.uk')
    expect(hostOf('The Race')).toBeNull()
    expect(hostOf('')).toBeNull()
  })
})

describe('the research user message', () => {
  const context = {
    now: new Date('2026-10-28T06:00:00Z'),
    timezone: 'Africa/Johannesburg',
    covered: [{ title: 'Verstappen wins in Mexico', url: 'https://formula1.com/x' }],
  }

  it("says when it is in the user's zone, what to skip, and what is already covered", () => {
    const text = researchUserMessage(briefFromSetup(f1), context)
    expect(text).toMatch(/Now: Wednesday,? 28 October 2026 at 08:00 \(Africa\/Johannesburg\)\./)
    expect(text).toContain('Skip: Rumours without a named source; betting.')
    expect(text).toContain(
      'Preferred sources: https://formula1.com/, https://the-race.com/, https://autosport.com/. Other reliable',
    )
    expect(text).toContain('- Verstappen wins in Mexico (https://formula1.com/x)')
    expect(text).toContain('Return at most 3 candidates.')
  })

  it('says sources are the only ones when the user ticked that', () => {
    expect(researchUserMessage(briefFromSetup(rust), { ...context, covered: [] })).toContain(
      'Sources, and only these: https://github.com/, https://blog.rust-lang.org/.\nNothing has been covered yet.',
    )
  })

  it('defaults to the basic web tools with four searches, and the filtered ones on request', () => {
    const basic = researchTools(undefined)
    expect(basic.map((t) => t.type)).toEqual(['web_search_20250305', 'web_fetch_20250910'])
    expect(basic[0]!.max_uses).toBe(4)
    const filtered = researchTools(['formula1.com'], 'filtered')
    expect(filtered.map((t) => t.type)).toEqual(['web_search_20260209', 'web_fetch_20260209'])
    expect(filtered[1]).toMatchObject({
      allowed_domains: ['formula1.com'],
      max_content_tokens: 6000,
    })
  })

  it('looks back twice as far on the first run, up to two weeks', () => {
    const text = researchUserMessage(briefFromSetup(f1), { ...context, covered: [] })
    expect(text).toContain('in the last 96 hours. This is the first run')
    expect(researchUserMessage(briefFromSetup(f1), context)).toContain('in the last 48 hours.')
    expect(lookbackHours(192, 0)).toBe(336)
    expect(lookbackHours(300, 0)).toBe(336)
  })

  it('looks back to the last story it kept after a quiet stretch, for up to a week', () => {
    expect(lookbackHours(48, 5, 20)).toBe(48)
    expect(lookbackHours(48, 5, 100.2)).toBe(101)
    expect(lookbackHours(48, 5, 500)).toBe(168)
    expect(lookbackHours(192, 5, 500)).toBe(192)
    const now = new Date('2026-12-08T08:00:00Z')
    const text = researchUserMessage(briefFromSetup(f1), {
      ...context,
      now,
      covered: [{ title: 'Old', url: 'https://example.com/old' }],
      lastFoundAt: now.getTime() - 4 * 86_400_000,
    })
    expect(text).toContain('in the last 96 hours. Nothing has been kept since then')
  })

  it('shows at most a hundred covered stories', () => {
    const covered = Array.from({ length: 150 }, (_, i) => ({ title: `t${i}`, url: `u${i}` }))
    const text = researchUserMessage(briefFromSetup(f1), { ...context, covered })
    expect(text).toContain('- t99 (u99)')
    expect(text).not.toContain('- t100 (u100)')
  })
})

describe('redate', () => {
  it('moves a day written into a playbook line to the run date, in the same style', () => {
    expect(redate('search: "F1 on this day 10 November"', '2026-11-13')).toBe(
      'search: "F1 on this day 13 November"',
    )
    expect(redate('https://en.wikipedia.org/wiki/November_10', '2026-12-01')).toBe(
      'https://en.wikipedia.org/wiki/December_1',
    )
    expect(redate('Formula 1 "November 10th" history', '2026-11-14')).toBe(
      'Formula 1 "November 14" history',
    )
  })

  it('leaves years and lines without a day alone', () => {
    expect(redate('F1 November 2026 news', '2026-11-13')).toBe('F1 November 2026 news')
    expect(redate('https://www.formula1.com/en/latest', '2026-11-13')).toBe(
      'https://www.formula1.com/en/latest',
    )
  })
})
