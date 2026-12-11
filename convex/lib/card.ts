'use node'

import { Resvg } from '@resvg/resvg-js'
import * as fontkit from 'fontkit'
import satori from 'satori'
import { CARD_FONT_FILES } from './cardFonts'
import {
  inkOn,
  slideCount,
  sourceLabel,
  type CardAlign,
  type CardContent,
  type CardDesign,
  type CardFont,
  type CardPosition,
  type CardTheme,
} from './cardDesign'

/**
 * Headline cards: the image Dispatchlet puts on posts for networks that need one (Instagram). The
 * automation's design decides the layout, font and colours; the text is sized to fit its space,
 * large when it is short, smaller and wrapped when it is long. Node only: run from a 'use node'
 * action.
 */

export const CARD_WIDTH = 1080
/** 4:5, the tallest shape Instagram shows in the feed without cropping. */
export const CARD_HEIGHT = 1350

const PAD_X = 88
const PAD_Y = 96
const INNER_W = CARD_WIDTH - 2 * PAD_X
const INNER_H = CARD_HEIGHT - 2 * PAD_Y

type SatoriFont = { name: string; data: Buffer; weight: 400 | 600; style: 'normal' }
const FAMILY: Record<CardFont, string> = {
  grotesk: 'Schibsted Grotesk',
  serif: 'Source Serif 4',
  condensed: 'Oswald',
}
const LINE_HEIGHT: Record<CardFont, number> = { grotesk: 1.1, serif: 1.12, condensed: 1.08 }

const satoriFonts = new Map<CardFont, SatoriFont[]>()
function fontsFor(font: CardFont): SatoriFont[] {
  let loaded = satoriFonts.get(font)
  if (!loaded) {
    const files = CARD_FONT_FILES[font]
    const make = (data: string, weight: 400 | 600): SatoriFont => ({
      name: FAMILY[font],
      data: Buffer.from(data, 'base64'),
      weight,
      style: 'normal',
    })
    loaded = [
      make(files.regular, 400),
      make(files.bold, 600),
      make(files.regularExt, 400),
      make(files.boldExt, 600),
    ]
    satoriFonts.set(font, loaded)
  }
  return loaded
}

type Metrics = { unitsPerEm: number; layout(text: string): { advanceWidth: number } }
const metricFonts = new Map<string, Metrics>()
function metricsFor(font: CardFont, weight: 400 | 600): Metrics {
  const key = `${font}-${weight}`
  let parsed = metricFonts.get(key)
  if (!parsed) {
    const data = Buffer.from(CARD_FONT_FILES[font][weight === 600 ? 'bold' : 'regular'], 'base64')
    parsed = fontkit.create(data) as unknown as Metrics
    metricFonts.set(key, parsed)
  }
  return parsed
}

function measure(
  text: string,
  font: CardFont,
  weight: 400 | 600,
  size: number,
  tracking: number,
): number {
  const metrics = metricsFor(font, weight)
  return (
    (metrics.layout(text).advanceWidth / metrics.unitsPerEm) * size +
    tracking * size * [...text].length
  )
}

/** The lines a text breaks into at a size and width, breaking between words as the renderer does. */
export function wrap(
  text: string,
  font: CardFont,
  weight: 400 | 600,
  size: number,
  width: number,
  tracking = 0,
): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (!line || measure(next, font, weight, size, tracking) <= width) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

/** The paragraphs a person's text holds: their own line breaks, blank ones dropped. */
function paragraphs(text: string): string[] {
  return text
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean)
}

/** Lines for text with the person's own line breaks kept, each paragraph wrapped to the width. */
function wrapAll(
  text: string,
  font: CardFont,
  weight: 400 | 600,
  size: number,
  width: number,
  tracking = 0,
): string[] {
  return paragraphs(text).flatMap((p) => wrap(p, font, weight, size, width, tracking))
}

/**
 * Lines as even as they can be at the same count: the narrowest width that still wraps the
 * paragraph into as many lines, so a headline does not end on one stranded word.
 */
export function balancedLines(
  text: string,
  font: CardFont,
  weight: 400 | 600,
  size: number,
  width: number,
  tracking = 0,
): string[] {
  return paragraphs(text).flatMap((p) => {
    const lines = wrap(p, font, weight, size, width, tracking)
    if (lines.length < 2) return lines
    const fits = (w: number) => {
      const tried = wrap(p, font, weight, size, w, tracking)
      return (
        tried.length <= lines.length &&
        tried.every((line) => measure(line, font, weight, size, tracking) <= w)
      )
    }
    let low = width / lines.length
    let high = width
    for (let i = 0; i < 14; i++) {
      const mid = (low + high) / 2
      if (fits(mid)) high = mid
      else low = mid
    }
    return wrap(p, font, weight, size, high, tracking)
  })
}

/**
 * The largest size, stepping down from `max`, at which the text fits the box: no word wider than
 * it and every line inside its height. `min` when nothing larger fits.
 */
export function fitSize(
  text: string,
  font: CardFont,
  weight: 400 | 600,
  box: { width: number; height: number },
  range: { max: number; min: number },
  tracking = 0,
  lineHeight = LINE_HEIGHT[font],
): number {
  // A little room spare, since the renderer's line breaks can differ by a word from ours.
  const width = box.width * 0.97
  // Lines the person broke by hand are kept whole when a size at or above `min` allows it.
  const typed = paragraphs(text)
  if (typed.length > 1)
    for (let size = range.max; size >= range.min; size -= 4) {
      const widest = Math.max(...typed.map((l) => measure(l, font, weight, size, tracking)))
      if (widest <= width && typed.length * size * lineHeight <= box.height) return size
    }
  for (let size = range.max; size > range.min; size -= 4) {
    const lines = wrapAll(text, font, weight, size, width, tracking)
    const widest = Math.max(...lines.map((l) => measure(l, font, weight, size, tracking)))
    if (widest <= width && lines.length * size * lineHeight <= box.height) return size
  }
  return range.min
}

type Node = { type: string; props: Record<string, unknown> }
function el(type: string, style: Record<string, unknown>, children?: unknown): Node {
  return { type, props: { style, children } }
}
const present = (nodes: (Node | null)[]): Node[] => nodes.filter((n): n is Node => n !== null)

/** How a post's card is set: the design's layout unless the post chose another, and its text. */
type Setting = { scale: number; align: CardAlign; position: CardPosition }

function alignStyle(align: CardAlign): Record<string, unknown> {
  return align === 'center'
    ? { alignItems: 'center', textAlign: 'center', justifyContent: 'center' }
    : { alignItems: 'flex-start', textAlign: 'left' }
}

/**
 * Text in its own box at the size that fits it, scaled by the post's choice, set line by line so
 * the breaks are the ones measured here (balanced, with the person's own breaks kept).
 */
function textBlock(
  text: string,
  design: CardDesign,
  setting: Setting,
  box: { width: number; height: number },
  range: { max: number; min: number },
  style: Record<string, unknown> = {},
  weight: 400 | 600 = 600,
  tracking = design.font === 'condensed' ? 0 : -0.02,
): Node {
  const lineHeight =
    typeof style.lineHeight === 'number' ? style.lineHeight : LINE_HEIGHT[design.font]
  const scaled = { max: range.max * setting.scale, min: range.min * setting.scale }
  const size = fitSize(text, design.font, weight, box, scaled, tracking, lineHeight)
  const lines = balancedLines(text, design.font, weight, size, box.width * 0.97, tracking)
  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      width: box.width,
      fontSize: size,
      fontWeight: weight,
      lineHeight,
      letterSpacing: `${tracking}em`,
      ...alignStyle(setting.align),
      ...style,
    },
    lines.map((line) => el('div', { display: 'flex', whiteSpace: 'nowrap' }, line)),
  )
}

/** The part of the card under the top row, holding the text where the post put it. */
function body(setting: Setting, children: Node[], style: Record<string, unknown> = {}): Node {
  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      flexGrow: 1,
      width: INNER_W,
      justifyContent:
        setting.position === 'top'
          ? 'flex-start'
          : setting.position === 'middle'
            ? 'center'
            : 'flex-end',
      ...alignStyle(setting.align),
      ...style,
    },
    children,
  )
}

function logoNode(logo: string | undefined): Node | null {
  if (!logo) return null
  return {
    type: 'img',
    props: { src: logo, style: { height: 72, maxWidth: 280, objectFit: 'contain' } },
  }
}

/** The row along the top: the accent mark on the left, the logo on the right. */
function topRow(theme: CardTheme, logo: string | undefined, mark = true): Node {
  return el(
    'div',
    {
      display: 'flex',
      width: INNER_W,
      height: 72,
      justifyContent: 'space-between',
      alignItems: 'flex-start',
    },
    present([
      mark
        ? el('div', { display: 'flex', width: 120, height: 12, background: theme.accent })
        : el('div', { display: 'flex' }),
      logoNode(logo),
    ]),
  )
}

function sourceLine(
  design: CardDesign,
  theme: CardTheme,
  setting: Setting,
  source: string,
  top = 56,
): Node | null {
  if (!design.showSource || !source.trim()) return null
  return el(
    'div',
    {
      display: 'flex',
      width: INNER_W,
      justifyContent: setting.align === 'center' ? 'center' : 'flex-start',
      marginTop: top,
      paddingTop: 32,
      borderTop: `2px solid ${theme.accent}`,
      fontSize: 40,
      fontWeight: 400,
      color: theme.text,
      opacity: 0.75,
    },
    sourceLabel(source),
  )
}

/** Space the source line takes, so the text above it is fitted to what is left. */
function sourceSpace(design: CardDesign, source: string, top = 56): number {
  return design.showSource && source.trim() ? top + 32 + 2 + 52 : 0
}

function page(theme: CardTheme, design: CardDesign, children: Node[], pad = true): Node {
  return el(
    'div',
    {
      // Satori adds padding outside width and height, so the box is the card less its padding.
      width: pad ? INNER_W : CARD_WIDTH,
      height: pad ? INNER_H : CARD_HEIGHT,
      display: 'flex',
      flexDirection: 'column',
      background: theme.background,
      color: theme.text,
      padding: pad ? `${PAD_Y}px ${PAD_X}px` : 0,
      fontFamily: FAMILY[design.font],
    },
    children,
  )
}

type Parts = {
  design: CardDesign
  theme: CardTheme
  card: CardContent
  setting: Setting
  logo?: string
}

function headlineLayout({ design, theme, card, setting, logo }: Parts) {
  const gap = 80
  const height = INNER_H - 72 - gap - sourceSpace(design, card.source)
  return page(theme, design, [
    topRow(theme, logo),
    body(
      setting,
      present([
        textBlock(
          card.headline,
          design,
          setting,
          { width: INNER_W, height },
          { max: 132, min: 48 },
        ),
        sourceLine(design, theme, setting, card.source),
      ]),
      { paddingTop: gap },
    ),
  ])
}

function bandLayout({ design, theme, card, setting, logo }: Parts) {
  const bandHeight = 260
  const label = (card.label || sourceLabel(card.source) || ' ').toUpperCase()
  const ink = inkOn(theme.accent)
  const bodyHeight = CARD_HEIGHT - bandHeight - 2 * PAD_Y
  const headlineHeight = bodyHeight - 40 - sourceSpace(design, card.source, 40)
  return page(
    theme,
    design,
    [
      el(
        'div',
        {
          display: 'flex',
          width: INNER_W,
          height: bandHeight,
          background: theme.accent,
          color: ink,
          padding: `0 ${PAD_X}px`,
          alignItems: 'center',
          justifyContent: 'space-between',
        },
        present([
          textBlock(
            label,
            design,
            { ...setting, scale: 1, align: 'left' },
            { width: logo ? INNER_W - 320 : INNER_W, height: 150 },
            { max: 64, min: 32 },
            { color: ink },
            600,
            0.06,
          ),
          logoNode(logo),
        ]),
      ),
      body(
        setting,
        present([
          textBlock(
            card.headline,
            design,
            setting,
            { width: INNER_W, height: headlineHeight },
            { max: 120, min: 48 },
          ),
          sourceLine(design, theme, setting, card.source, 40),
        ]),
        { flexGrow: 0, height: bodyHeight, margin: `${PAD_Y}px ${PAD_X}px` },
      ),
    ],
    false,
  )
}

function numberLayout(parts: Parts) {
  const { design, theme, card, setting, logo } = parts
  if (!card.highlight) return headlineLayout(parts)
  const numberHeight = 420
  const headlineHeight =
    INNER_H - 72 - numberHeight - 48 - 40 - sourceSpace(design, card.source, 40)
  return page(theme, design, [
    topRow(theme, logo),
    body(
      setting,
      present([
        textBlock(
          card.highlight,
          design,
          setting,
          { width: INNER_W, height: numberHeight },
          { max: 380, min: 120 },
          { color: theme.accent, lineHeight: 1 },
        ),
        el('div', { display: 'flex', height: 48 }),
        textBlock(
          card.headline,
          design,
          setting,
          { width: INNER_W, height: headlineHeight },
          { max: 88, min: 44 },
        ),
        sourceLine(design, theme, setting, card.source, 40),
      ]),
      { paddingTop: 40 },
    ),
  ])
}

function quoteLayout({ design, theme, card, setting, logo }: Parts) {
  const markHeight = 200
  const byHeight = card.label ? 84 : 0
  const height = INNER_H - 72 - markHeight - byHeight - 40 - sourceSpace(design, card.source, 40)
  return page(theme, design, [
    topRow(theme, logo, false),
    body(
      setting,
      present([
        el(
          'div',
          {
            display: 'flex',
            height: markHeight,
            fontSize: 320,
            lineHeight: 1,
            fontWeight: 600,
            color: theme.accent,
          },
          '“',
        ),
        textBlock(
          card.headline,
          design,
          setting,
          { width: INNER_W, height },
          { max: 104, min: 44 },
          {},
          400,
        ),
        card.label
          ? el(
              'div',
              {
                display: 'flex',
                marginTop: 32,
                fontSize: 44,
                fontWeight: 600,
                color: theme.accent,
              },
              `— ${card.label}`,
            )
          : null,
        sourceLine(design, theme, setting, card.source, 40),
      ]),
      { paddingTop: 40 },
    ),
  ])
}

/** A slide after the headline: where it sits in the carousel, then one fact from the story. */
function factLayout({ design, theme, card, setting, logo }: Parts, slide: number) {
  const fact = card.facts?.[slide - 1] ?? ''
  const height = INNER_H - 72 - 80 - sourceSpace(design, card.source)
  return page(theme, design, [
    el(
      'div',
      {
        display: 'flex',
        width: INNER_W,
        height: 72,
        justifyContent: 'space-between',
        alignItems: 'flex-start',
      },
      present([
        el(
          'div',
          {
            display: 'flex',
            alignItems: 'center',
            gap: 20,
            fontSize: 36,
            fontWeight: 600,
            color: theme.accent,
            letterSpacing: '0.04em',
          },
          [
            el('div', { display: 'flex', width: 48, height: 12, background: theme.accent }),
            `${slide + 1} / ${slideCount(card)}`,
          ],
        ),
        logoNode(logo),
      ]),
    ),
    body(
      setting,
      present([
        textBlock(fact, design, setting, { width: INNER_W, height }, { max: 96, min: 44 }),
        sourceLine(design, theme, setting, card.source),
      ]),
      { paddingTop: 80 },
    ),
  ])
}

/**
 * A PNG of one slide of a card: the headline at 0, then its facts. `logo` is the design's logo as a data URL, when it has one. The card's own
 * style, when it has one, overrides the design's layout and sets its text.
 */
export async function renderCard(
  design: CardDesign,
  theme: CardTheme,
  card: CardContent,
  logo?: string,
  slide = 0,
): Promise<Uint8Array> {
  const style = card.style
  const setting: Setting = {
    scale: (style?.size ?? 100) / 100,
    align: style?.align ?? 'left',
    position: style?.position ?? 'bottom',
  }
  const layout = style?.layout ?? design.layout
  const parts: Parts = { design: { ...design, layout }, theme, card, setting, logo }
  const tree =
    slide > 0 && card.facts?.[slide - 1]
      ? factLayout(parts, slide)
      : layout === 'band'
        ? bandLayout(parts)
        : layout === 'number'
          ? numberLayout(parts)
          : layout === 'quote'
            ? quoteLayout(parts)
            : headlineLayout(parts)
  const svg = await satori(tree as never, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: fontsFor(design.font),
  })
  return new Uint8Array(new Resvg(svg).render().asPng())
}
