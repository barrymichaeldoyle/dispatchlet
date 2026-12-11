import { v, type Infer } from 'convex/values'

/**
 * How an automation's headline cards look: a layout, a font, and themes (colours) that change with
 * the story. Shared by the renderer, the writer and the app, so it stays free of Node APIs.
 */

export const CARD_LAYOUTS = ['headline', 'band', 'number', 'quote'] as const
export type CardLayout = (typeof CARD_LAYOUTS)[number]

export const CARD_LAYOUT_NAMES: Record<CardLayout, { name: string; note: string }> = {
  headline: { name: 'Headline', note: 'A big headline with the source under it.' },
  band: { name: 'Band', note: 'A coloured band with a short label, then the headline.' },
  number: { name: 'Big number', note: 'A number from the story, such as P1 or £2bn, above it.' },
  quote: { name: 'Quote', note: 'A quote from the story, with who said it.' },
}

export const CARD_FONTS = ['grotesk', 'serif', 'condensed'] as const
export type CardFont = (typeof CARD_FONTS)[number]

export const CARD_FONT_NAMES: Record<CardFont, string> = {
  grotesk: 'Grotesk (Schibsted Grotesk)',
  serif: 'Serif (Source Serif)',
  condensed: 'Condensed (Oswald)',
}

/**
 * Networks that may also carry the headline card, as one image in place of the link card. The
 * story's link then goes in the text. Instagram always carries it.
 */
export const CARD_NETWORKS = [
  'twitter',
  'linkedin',
  'threads',
  'bluesky',
  'mastodon',
  'facebook',
] as const

/** Whether a design puts its card on a network's posts. */
export function cardOn(design: Pick<CardDesign, 'networks'>, service: string): boolean {
  return service === 'instagram' || (design.networks ?? []).includes(service)
}

export const CARD_ALIGNS = ['left', 'center'] as const
export type CardAlign = (typeof CARD_ALIGNS)[number]
export const CARD_POSITIONS = ['top', 'middle', 'bottom'] as const
export type CardPosition = (typeof CARD_POSITIONS)[number]
/** Text size as a percentage of the size that fits on its own. */
export const CARD_SIZE = { min: 70, max: 130, step: 5 } as const
/** Line breaks a person may type into a card's text. */
const MAX_LINES = 8

export type CardTheme = {
  name: string
  /** For the writer: which stories get this theme, in the person's words. */
  when: string
  /** Words that choose this theme outright when a story mentions them. */
  keywords: string[]
  background: string
  text: string
  accent: string
}

export type CardDesign = Infer<typeof cardDesignValidator>

/** What one card says. Written by the writer, editable before a post is approved. */
export type CardContent = {
  /** A short kicker for the band, or who is quoted. */
  label?: string
  headline: string
  /** The big number for the number layout. */
  highlight?: string
  source: string
  theme?: string
  /** One post's changes to how its card is set: everything else follows the design. */
  style?: CardStyle
  /** The carousel's slides after the headline, one fact each. */
  facts?: string[]
}

export type CardStyle = Infer<typeof cardStyleValidator>

export const MAX_THEMES = 12
/** Slides after the headline when a design makes carousels. */
export const MAX_FACT_SLIDES = 3
export const LIMITS = {
  themeName: 30,
  when: 200,
  keyword: 40,
  keywords: 20,
  label: 28,
  headline: 140,
  highlight: 10,
  fact: 120,
}

export const DEFAULT_CARD_DESIGN: CardDesign = {
  layout: 'headline',
  font: 'grotesk',
  showSource: true,
  themes: [
    {
      name: 'Default',
      when: 'Any story no other theme fits.',
      keywords: [],
      background: '#f4f4f1',
      text: '#1a1a1a',
      accent: '#0f6e56',
    },
  ],
}

const themeValidator = v.object({
  name: v.string(),
  when: v.string(),
  keywords: v.array(v.string()),
  background: v.string(),
  text: v.string(),
  accent: v.string(),
})

export const cardDesignValidator = v.object({
  layout: v.union(...CARD_LAYOUTS.map((l) => v.literal(l))),
  font: v.union(...CARD_FONTS.map((f) => v.literal(f))),
  showSource: v.boolean(),
  /** Follow the headline with slides of the story's key facts, as one Instagram carousel. */
  carousel: v.optional(v.boolean()),
  /** Text networks whose posts also carry the card (CARD_NETWORKS); Instagram always does. */
  networks: v.optional(v.array(v.string())),
  logo: v.optional(v.id('_storage')),
  themes: v.array(themeValidator),
})

export const cardStyleValidator = v.object({
  layout: v.optional(v.union(...CARD_LAYOUTS.map((l) => v.literal(l)))),
  size: v.optional(v.number()),
  align: v.optional(v.union(...CARD_ALIGNS.map((a) => v.literal(a)))),
  position: v.optional(v.union(...CARD_POSITIONS.map((p) => v.literal(p)))),
})

export const cardContentValidator = v.object({
  label: v.optional(v.string()),
  headline: v.string(),
  highlight: v.optional(v.string()),
  theme: v.optional(v.string()),
  style: v.optional(cardStyleValidator),
  facts: v.optional(v.array(v.string())),
})

/** A card's content with its source, as the renderer takes it. */
export const cardRenderValidator = v.object({ ...cardContentValidator.fields, source: v.string() })

const HEX = /^#[0-9a-f]{6}$/i

/** What is wrong with a design, in words fit to show, or null when it can be saved. */
export function designProblem(design: CardDesign): string | null {
  if (!design.themes.length) return 'Keep at least one theme.'
  if (design.themes.length > MAX_THEMES) return `Use ${MAX_THEMES} themes at most.`
  if (design.networks?.some((n) => !(CARD_NETWORKS as readonly string[]).includes(n)))
    return 'Cards can only go on the networks listed.'
  const names = new Set<string>()
  for (const theme of design.themes) {
    const name = theme.name.trim()
    if (!name) return 'Give every theme a name.'
    if (name.length > LIMITS.themeName) return `Keep theme names to ${LIMITS.themeName} characters.`
    if (names.has(name.toLowerCase())) return `Two themes are called ${name}.`
    names.add(name.toLowerCase())
    if (theme.when.length > LIMITS.when)
      return `Keep “when to use” to ${LIMITS.when} characters (${name}).`
    if (theme.keywords.length > LIMITS.keywords)
      return `Use ${LIMITS.keywords} keywords at most (${name}).`
    if (theme.keywords.some((k) => k.length > LIMITS.keyword))
      return `Keep keywords to ${LIMITS.keyword} characters (${name}).`
    for (const color of [theme.background, theme.text, theme.accent])
      if (!HEX.test(color)) return `${color} is not a colour like #1a1a1a (${name}).`
  }
  return null
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** WCAG contrast ratio of two #rrggbb colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  if (!HEX.test(a) || !HEX.test(b)) return 21
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Black or white, whichever reads better on a colour: for text on the accent band. */
export function inkOn(hex: string): string {
  return contrast(hex, '#111111') >= contrast(hex, '#ffffff') ? '#111111' : '#ffffff'
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** How many times a theme's keywords appear in the text, as whole words. */
function keywordHits(theme: CardTheme, text: string): number {
  let hits = 0
  for (const keyword of theme.keywords) {
    const k = keyword.trim()
    if (!k) continue
    const found = text.match(
      new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(k)}(?=$|[^\\p{L}\\p{N}])`, 'giu'),
    )
    hits += found?.length ?? 0
  }
  return hits
}

/**
 * The theme a story's card gets. Keywords decide when they match, the most matches winning; then
 * the writer's choice if it names a theme; then the first theme.
 */
export function pickTheme(
  design: CardDesign,
  storyText: string,
  suggested?: string | null,
): CardTheme {
  const [first] = design.themes
  const fallback = first ?? DEFAULT_CARD_DESIGN.themes[0]!
  let best: CardTheme | null = null
  let bestHits = 0
  for (const theme of design.themes) {
    const hits = keywordHits(theme, storyText)
    if (hits > bestHits) {
      best = theme
      bestHits = hits
    }
  }
  if (best) return best
  const named = suggested
    ? design.themes.find((t) => t.name.toLowerCase() === suggested.trim().toLowerCase())
    : undefined
  return named ?? fallback
}

/** The theme a saved card names, or the first. */
export function themeNamed(design: CardDesign, name: string | undefined): CardTheme {
  return (
    design.themes.find((t) => t.name.toLowerCase() === name?.trim().toLowerCase()) ??
    design.themes[0] ??
    DEFAULT_CARD_DESIGN.themes[0]!
  )
}

function cut(s: string | null | undefined, max: number): string | undefined {
  const t = s?.replace(/\s+/g, ' ').trim()
  if (!t) return undefined
  return [...t].length <= max
    ? t
    : `${[...t]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
}

/**
 * The source as a card shows it: the publication, without the note after it in brackets
 * ("mercedesamgf1.com (team race report)" becomes "mercedesamgf1.com"), cut at a word if long.
 */
export function sourceLabel(source: string, max = 48): string {
  const t = source.replace(/\s+/g, ' ').trim()
  const name = t.replace(/\s*[([].*$/, '').trim() || t
  if ([...name].length <= max) return name
  const head = [...name].slice(0, max - 1).join('')
  const space = head.lastIndexOf(' ')
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`
}

/** Text that may hold line breaks: each line trimmed, blank lines dropped, then cut to `max`. */
function cutLines(s: string, max: number): string {
  const lines = s
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const kept = [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')]
    .filter(Boolean)
    .join('\n')
  return [...kept].length <= max
    ? kept
    : `${[...kept]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
}

/** A post's card settings, with only the choices that differ from the design's defaults. */
export function cleanStyle(style: CardStyle | null | undefined): CardStyle | undefined {
  if (!style) return undefined
  const clean: CardStyle = {}
  if (style.layout) clean.layout = style.layout
  if (typeof style.size === 'number' && Number.isFinite(style.size)) {
    const size = Math.round(style.size / CARD_SIZE.step) * CARD_SIZE.step
    const clamped = Math.min(CARD_SIZE.max, Math.max(CARD_SIZE.min, size))
    if (clamped !== 100) clean.size = clamped
  }
  if (style.align && style.align !== 'left') clean.align = style.align
  if (style.position && style.position !== 'bottom') clean.position = style.position
  return Object.keys(clean).length ? clean : undefined
}

/**
 * What a screen reader hears for a card: what it says, in reading order, and where it is from.
 * The caption carries the rest, so this stays short.
 */
export function cardAltText(card: CardContent, slide = 0): string {
  const fact = slide > 0 ? card.facts?.[slide - 1] : undefined
  if (fact) {
    const source = card.source.trim() ? ` From ${sourceLabel(card.source)}.` : ''
    const said = fact.trim().replace(/[.!?…]?$/, (end) => end || '.')
    return `Slide ${slide + 1} of ${slideCount(card)}: ${said}${source}`
  }
  const headline = card.headline.replace(/\s+/g, ' ').trim()
  const parts = [
    card.highlight?.trim(),
    card.label?.trim() && card.label.trim() !== headline ? card.label.trim() : undefined,
    headline,
  ].filter(Boolean)
  const source = card.source.trim() ? ` From ${sourceLabel(card.source)}.` : ''
  const said = parts.join('. ').replace(/[.!?…]?$/, (end) => end || '.')
  return `Headline card: ${said}${source}`
}

/** Trims what the writer gave for a card to the limits, dropping what is empty. */
export function cleanContent(content: {
  label?: string | null
  headline: string
  highlight?: string | null
  theme?: string | null
  style?: CardStyle | null
  facts?: (string | null)[] | null
}): Omit<CardContent, 'source'> {
  const facts = (content.facts ?? [])
    .map((fact) => cut(fact, LIMITS.fact))
    .filter((fact): fact is string => Boolean(fact))
    .slice(0, MAX_FACT_SLIDES)
  return {
    label: cut(content.label, LIMITS.label),
    headline: cutLines(content.headline, LIMITS.headline),
    highlight: cut(content.highlight, LIMITS.highlight),
    theme: content.theme?.trim() || undefined,
    style: cleanStyle(content.style),
    facts: facts.length ? facts : undefined,
  }
}

/** How many images a card makes: the headline, then a slide per fact. */
export function slideCount(card: Pick<CardContent, 'facts'>): number {
  return 1 + (card.facts?.length ?? 0)
}

/**
 * A key fact without the research note on where it came from ("…, per ESPN's race coverage."),
 * since the slide's source line names the story's outlet.
 */
function withoutAttribution(fact: string): string {
  return fact
    .trim()
    .replace(/,?\s+(?:per|according to|via|reports?|reported by)\s+[^,.;]+[.]?$/i, '.')
    .replace(/\.\.$/, '.')
}

/**
 * The card a post gets: the writer's text, trimmed, with the story's title when it gave none, a
 * highlight kept only if the story really has it, and the theme chosen by pickTheme.
 */
export function cardFromDraft(
  design: CardDesign,
  story: { title: string; summary?: string; keyFacts?: string[] },
  draft?: {
    label?: string | null
    headline: string
    highlight?: string | null
    theme?: string | null
    facts?: string[] | null
  } | null,
): Omit<CardContent, 'source'> {
  const content = cleanContent(draft ?? { headline: story.title })
  if (!design.carousel) content.facts = undefined
  // A carousel without the writer's facts uses the story's own, where they fit a slide whole.
  else if (!content.facts)
    content.facts = cleanContent({
      headline: '',
      facts: (story.keyFacts ?? [])
        .map(withoutAttribution)
        .filter((f) => [...f].length <= LIMITS.fact),
    }).facts
  if (!content.headline) content.headline = cleanContent({ headline: story.title }).headline
  const facts = [story.title, story.summary ?? '', ...(story.keyFacts ?? [])].join('\n')
  if (content.highlight && !facts.toLowerCase().includes(content.highlight.toLowerCase()))
    content.highlight = undefined
  return { ...content, theme: pickTheme(design, facts, content.theme).name }
}
