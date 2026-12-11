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
}

export const MAX_THEMES = 12
export const LIMITS = {
  themeName: 30,
  when: 200,
  keyword: 40,
  keywords: 20,
  label: 28,
  headline: 140,
  highlight: 10,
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
  logo: v.optional(v.id('_storage')),
  themes: v.array(themeValidator),
})

export const cardContentValidator = v.object({
  label: v.optional(v.string()),
  headline: v.string(),
  highlight: v.optional(v.string()),
  theme: v.optional(v.string()),
})

const HEX = /^#[0-9a-f]{6}$/i

/** What is wrong with a design, in words fit to show, or null when it can be saved. */
export function designProblem(design: CardDesign): string | null {
  if (!design.themes.length) return 'Keep at least one theme.'
  if (design.themes.length > MAX_THEMES) return `Use ${MAX_THEMES} themes at most.`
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

/** Trims what the writer gave for a card to the limits, dropping what is empty. */
export function cleanContent(content: {
  label?: string | null
  headline: string
  highlight?: string | null
  theme?: string | null
}): Omit<CardContent, 'source'> {
  return {
    label: cut(content.label, LIMITS.label),
    headline: cut(content.headline, LIMITS.headline) ?? '',
    highlight: cut(content.highlight, LIMITS.highlight),
    theme: content.theme?.trim() || undefined,
  }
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
  } | null,
): Omit<CardContent, 'source'> {
  const content = cleanContent(draft ?? { headline: story.title })
  if (!content.headline) content.headline = cleanContent({ headline: story.title }).headline
  const facts = [story.title, story.summary ?? '', ...(story.keyFacts ?? [])].join('\n')
  if (content.highlight && !facts.toLowerCase().includes(content.highlight.toLowerCase()))
    content.highlight = undefined
  return { ...content, theme: pickTheme(design, facts, content.theme).name }
}
