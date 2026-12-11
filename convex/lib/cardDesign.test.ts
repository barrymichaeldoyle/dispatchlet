import { describe, expect, it, vi } from 'vitest'
import {
  cardAltText,
  cardFromDraft,
  cleanContent,
  cleanStyle,
  contrast,
  cardOn,
  DEFAULT_CARD_DESIGN,
  designProblem,
  inkOn,
  pickTheme,
  slideCount,
  sourceLabel,
  type CardDesign,
} from './cardDesign'

const theme = (name: string, keywords: string[] = []) => ({
  name,
  when: `${name} stories`,
  keywords,
  background: '#111111',
  text: '#ffffff',
  accent: '#ff0000',
})

const f1: CardDesign = {
  ...DEFAULT_CARD_DESIGN,
  layout: 'number',
  themes: [
    theme('Default'),
    theme('Ferrari', ['Ferrari', 'Leclerc', 'Hamilton']),
    theme('McLaren', ['McLaren', 'Norris', 'Piastri']),
  ],
}

describe('choosing a card theme', () => {
  it('lets keywords decide, the most mentions winning, as whole words', () => {
    expect(pickTheme(f1, 'Leclerc beats Norris and Piastri to pole').name).toBe('McLaren')
    expect(pickTheme(f1, 'Hamilton says Ferrari found pace').name).toBe('Ferrari')
    // "Norrisville" is not Norris.
    expect(pickTheme(f1, 'A race in Norrisville').name).toBe('Default')
  })

  it("falls back to the writer's choice, then the first theme", () => {
    expect(pickTheme(f1, 'The calendar grows to 25 races', 'mclaren').name).toBe('McLaren')
    expect(pickTheme(f1, 'The calendar grows to 25 races', 'Williams').name).toBe('Default')
    expect(pickTheme(f1, 'Leclerc on pole', 'McLaren').name).toBe('Ferrari')
  })
})

describe('what a card says', () => {
  const story = {
    title: 'Russell wins in Las Vegas from pole',
    summary: 'George Russell converted P1 into victory.',
    keyFacts: ['Russell started P1', 'Margin of 4.2 seconds'],
  }

  it('keeps a big number only when the story has it', () => {
    expect(
      cardFromDraft(f1, story, { headline: 'Russell wins', highlight: 'P1', theme: null }),
    ).toMatchObject({ highlight: 'P1' })
    expect(
      cardFromDraft(f1, story, { headline: 'Russell wins', highlight: '12s', theme: null })
        .highlight,
    ).toBeUndefined()
  })

  it("uses the story's title when the writer gave no card", () => {
    expect(cardFromDraft(f1, story)).toMatchObject({
      headline: 'Russell wins in Las Vegas from pole',
      theme: 'Default',
    })
  })

  it('trims text to the limits and drops what is empty', () => {
    const long = cleanContent({ headline: 'word '.repeat(60), label: '  ', highlight: null })
    expect([...long.headline].length).toBeLessThanOrEqual(140)
    expect(long.headline.endsWith('…')).toBe(true)
    expect(long.label).toBeUndefined()
  })
})

describe('a design that can be saved', () => {
  it('needs named themes with real colours', () => {
    expect(designProblem(f1)).toBeNull()
    expect(designProblem({ ...f1, themes: [] })).toMatch(/at least one/)
    expect(designProblem({ ...f1, themes: [theme('A'), theme('a')] })).toMatch(/Two themes/)
    expect(designProblem({ ...f1, themes: [{ ...theme('A'), text: 'red' }] })).toMatch(/colour/)
  })

  it('reads contrast the way WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrast('#777777', '#888888')).toBeLessThan(1.5)
    expect(inkOn('#ff8000')).toBe('#111111')
    expect(inkOn('#00205b')).toBe('#ffffff')
  })
})

describe('who gets cards on real posts', () => {
  const DAY = 86_400_000
  const now = Date.now()
  const plan = (status: string, periodEnd = now + 10 * DAY) => ({
    status,
    periodStart: now - 20 * DAY,
    periodEnd,
  })

  it('is the paid plan, or an address given them', async () => {
    const { cardsAllowed } = await import('./limits')
    expect(cardsAllowed({ email: 'a@b.co' }, now)).toBe(false)
    expect(cardsAllowed({ plan: plan('active') }, now)).toBe(true)
    expect(cardsAllowed({ plan: plan('canceled') }, now)).toBe(false)
    expect(cardsAllowed({ plan: plan('active', now - 3 * DAY) }, now)).toBe(false)
    // An own Anthropic key pays for the AI, not for cards.
    expect(cardsAllowed({ anthropicKeyEnc: 'k', email: 'a@b.co' }, now)).toBe(false)
    vi.stubEnv('CARDS_FOR_EMAILS', 'x@y.co, A@B.co')
    expect(cardsAllowed({ email: 'a@b.co' }, now)).toBe(true)
    vi.unstubAllEnvs()
  })
})

describe('suggested themes', () => {
  it('fixes unreadable text, bad colours and keywords two themes share', async () => {
    const { cleanSuggestion } = await import('./ai/themes')
    const themes = cleanSuggestion([
      {
        name: 'Default',
        when: 'Any',
        keywords: ['x'],
        background: '#ffffff',
        text: '#fefefe',
        accent: 'red',
      },
      {
        name: 'McLaren',
        when: 'M',
        keywords: ['McLaren', 'Hamilton'],
        background: '#ff8000',
        text: '#111111',
        accent: '#000000',
      },
      {
        name: 'Mercedes',
        when: 'M',
        keywords: ['Mercedes', 'hamilton'],
        background: '#00a19b',
        text: '#000000',
        accent: '#000000',
      },
      {
        name: 'mclaren',
        when: 'dup',
        keywords: [],
        background: '#000000',
        text: '#ffffff',
        accent: '#ffffff',
      },
    ])
    expect(themes.map((t) => t.name)).toEqual(['Default', 'McLaren', 'Mercedes'])
    expect(themes[0]).toMatchObject({ keywords: [], text: '#111111', accent: '#111111' })
    expect(themes[1]!.keywords).toEqual(['McLaren'])
    expect(themes[2]!.keywords).toEqual(['Mercedes'])
  })
})

describe('the source line on a card', () => {
  it('shows the publication without the note in brackets', () => {
    expect(sourceLabel('mercedesamgf1.com (Mercedes-AMG PETRONAS F1 Team race report)')).toBe(
      'mercedesamgf1.com',
    )
    expect(sourceLabel('Reuters')).toBe('Reuters')
  })

  it('cuts a long name at a word', () => {
    const label = sourceLabel(
      'The Very Long Name Of A Motorsport Publication From Somewhere Far Away',
    )
    expect(label.endsWith('…')).toBe(true)
    expect([...label].length).toBeLessThanOrEqual(48)
    expect(label).toBe('The Very Long Name Of A Motorsport Publication…')
  })
})

describe('a post’s own card settings', () => {
  it('keeps typed line breaks and drops blank lines', () => {
    expect(
      cleanContent({ headline: '  Mercedes clinch \n\n  the title  \r\n as Norris wins ' })
        .headline,
    ).toBe('Mercedes clinch\nthe title\nas Norris wins')
  })

  it('joins lines past the limit onto the last one', () => {
    const headline = cleanContent({ headline: 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj' }).headline
    expect(headline.split('\n')).toHaveLength(8)
    expect(headline.endsWith('h i j')).toBe(true)
  })

  it('keeps only choices that differ from the design', () => {
    expect(cleanStyle({ align: 'left', position: 'bottom', size: 100 })).toBeUndefined()
    expect(cleanStyle({ align: 'center', size: 87 })).toEqual({ align: 'center', size: 85 })
    expect(cleanStyle({ size: 400, layout: 'band' })).toEqual({ size: 130, layout: 'band' })
    expect(cleanStyle({ size: Number.NaN, position: 'top' })).toEqual({ position: 'top' })
  })
})

describe('the alt text a card carries', () => {
  it('reads the card in order and names the source', () => {
    expect(
      cardAltText({
        headline: 'Mercedes clinch the title\nas Norris wins',
        highlight: 'P1',
        source: 'mercedesamgf1.com (race report)',
      }),
    ).toBe('Headline card: P1. Mercedes clinch the title as Norris wins. From mercedesamgf1.com.')
  })

  it('keeps the headline’s own ending', () => {
    expect(cardAltText({ headline: 'Is this the end?', source: '' })).toBe(
      'Headline card: Is this the end?',
    )
  })
})

describe('carousels', () => {
  const story = {
    title: 'Mercedes clinch the title',
    keyFacts: ['Mercedes scored 38 points.', 'x'.repeat(200), 'Norris won from pole.'],
  }

  it('keeps the writer’s facts only when the design makes carousels', () => {
    const draft = {
      headline: 'Mercedes clinch it',
      facts: ['One.', ' ', 'Two.', 'Three.', 'Four.'],
    }
    expect(cardFromDraft(DEFAULT_CARD_DESIGN, story, draft).facts).toBeUndefined()
    const card = cardFromDraft({ ...DEFAULT_CARD_DESIGN, carousel: true }, story, draft)
    expect(card.facts).toEqual(['One.', 'Two.', 'Three.'])
    expect(slideCount(card)).toBe(4)
  })

  it('falls back to the story’s key facts that fit a slide whole', () => {
    const card = cardFromDraft({ ...DEFAULT_CARD_DESIGN, carousel: true }, story, {
      headline: 'Mercedes clinch it',
    })
    expect(card.facts).toEqual(['Mercedes scored 38 points.', 'Norris won from pole.'])
  })

  it('drops the research note on where a fallback fact came from', () => {
    const card = cardFromDraft(
      { ...DEFAULT_CARD_DESIGN, carousel: true },
      {
        title: 'Norris wins',
        keyFacts: ["Lando Norris won, holding off Max Verstappen, per ESPN's race coverage."],
      },
      { headline: 'Norris wins' },
    )
    expect(card.facts).toEqual(['Lando Norris won, holding off Max Verstappen.'])
  })

  it('describes each slide for screen readers', () => {
    const card = {
      headline: 'Mercedes clinch it',
      facts: ['Norris won from pole'],
      source: 'f1.com',
    }
    expect(cardAltText(card, 1)).toBe('Slide 2 of 2: Norris won from pole. From f1.com.')
  })
})

describe('cards on text networks', () => {
  it('always go on Instagram, and elsewhere only where the design says', () => {
    expect(cardOn(DEFAULT_CARD_DESIGN, 'instagram')).toBe(true)
    expect(cardOn(DEFAULT_CARD_DESIGN, 'linkedin')).toBe(false)
    expect(cardOn({ networks: ['linkedin'] }, 'linkedin')).toBe(true)
  })
  it('only on networks that can take one', () => {
    expect(designProblem({ ...DEFAULT_CARD_DESIGN, networks: ['tiktok'] })).toMatch(/networks/)
    expect(designProblem({ ...DEFAULT_CARD_DESIGN, networks: ['bluesky'] })).toBeNull()
  })
})
