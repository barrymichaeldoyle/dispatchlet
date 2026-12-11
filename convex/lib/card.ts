'use node'

import { Resvg } from '@resvg/resvg-js'
import * as fontkit from 'fontkit'
import satori from 'satori'
import { CARD_FONT_FILES } from './cardFonts'
import {
  inkOn,
  sourceLabel,
  type CardContent,
  type CardDesign,
  type CardFont,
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
  for (let size = range.max; size > range.min; size -= 4) {
    const lines = wrap(text, font, weight, size, width, tracking)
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

/** Text in its own box, at the size that fits it. */
function textBlock(
  text: string,
  design: CardDesign,
  box: { width: number; height: number },
  range: { max: number; min: number },
  style: Record<string, unknown> = {},
  weight: 400 | 600 = 600,
  tracking = design.font === 'condensed' ? 0 : -0.02,
): Node {
  const lineHeight =
    typeof style.lineHeight === 'number' ? style.lineHeight : LINE_HEIGHT[design.font]
  const size = fitSize(text, design.font, weight, box, range, tracking, lineHeight)
  return el(
    'div',
    {
      display: 'flex',
      width: box.width,
      fontSize: size,
      fontWeight: weight,
      lineHeight,
      letterSpacing: `${tracking}em`,
      ...style,
    },
    text,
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

function sourceLine(design: CardDesign, theme: CardTheme, source: string, top = 56): Node | null {
  if (!design.showSource || !source.trim()) return null
  return el(
    'div',
    {
      display: 'flex',
      width: INNER_W,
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
      justifyContent: 'space-between',
      background: theme.background,
      color: theme.text,
      padding: pad ? `${PAD_Y}px ${PAD_X}px` : 0,
      fontFamily: FAMILY[design.font],
    },
    children,
  )
}

function headlineLayout(design: CardDesign, theme: CardTheme, card: CardContent, logo?: string) {
  const height = INNER_H - 72 - 80 - sourceSpace(design, card.source)
  return page(theme, design, [
    topRow(theme, logo),
    el(
      'div',
      { display: 'flex', flexDirection: 'column', width: INNER_W },
      present([
        textBlock(card.headline, design, { width: INNER_W, height }, { max: 132, min: 48 }),
        sourceLine(design, theme, card.source),
      ]),
    ),
  ])
}

function bandLayout(design: CardDesign, theme: CardTheme, card: CardContent, logo?: string) {
  const bandHeight = 260
  const label = (card.label || card.source || ' ').toUpperCase()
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
            { width: logo ? INNER_W - 320 : INNER_W, height: 150 },
            { max: 64, min: 32 },
            { color: ink },
            600,
            0.06,
          ),
          logoNode(logo),
        ]),
      ),
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          width: INNER_W,
          height: bodyHeight,
          margin: `${PAD_Y}px ${PAD_X}px`,
        },
        present([
          textBlock(
            card.headline,
            design,
            { width: INNER_W, height: headlineHeight },
            { max: 120, min: 48 },
          ),
          sourceLine(design, theme, card.source, 40),
        ]),
      ),
    ],
    false,
  )
}

function numberLayout(design: CardDesign, theme: CardTheme, card: CardContent, logo?: string) {
  if (!card.highlight) return headlineLayout(design, theme, card, logo)
  const numberHeight = 420
  const headlineHeight =
    INNER_H - 72 - numberHeight - 48 - 40 - sourceSpace(design, card.source, 40)
  return page(theme, design, [
    topRow(theme, logo),
    el(
      'div',
      { display: 'flex', flexDirection: 'column', width: INNER_W },
      present([
        textBlock(
          card.highlight,
          design,
          { width: INNER_W, height: numberHeight },
          { max: 380, min: 120 },
          { color: theme.accent, lineHeight: 1 },
        ),
        el('div', { display: 'flex', height: 48 }),
        textBlock(
          card.headline,
          design,
          { width: INNER_W, height: headlineHeight },
          { max: 88, min: 44 },
        ),
        sourceLine(design, theme, card.source, 40),
      ]),
    ),
  ])
}

function quoteLayout(design: CardDesign, theme: CardTheme, card: CardContent, logo?: string) {
  const markHeight = 200
  const byHeight = card.label ? 84 : 0
  const height = INNER_H - 72 - markHeight - byHeight - 40 - sourceSpace(design, card.source, 40)
  return page(theme, design, [
    topRow(theme, logo, false),
    el(
      'div',
      { display: 'flex', flexDirection: 'column', width: INNER_W },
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
        sourceLine(design, theme, card.source, 40),
      ]),
    ),
  ])
}

/** A PNG of one card. `logo` is the design's logo as a data URL, when it has one. */
export async function renderCard(
  design: CardDesign,
  theme: CardTheme,
  card: CardContent,
  logo?: string,
): Promise<Uint8Array> {
  const tree =
    design.layout === 'band'
      ? bandLayout(design, theme, card, logo)
      : design.layout === 'number'
        ? numberLayout(design, theme, card, logo)
        : design.layout === 'quote'
          ? quoteLayout(design, theme, card, logo)
          : headlineLayout(design, theme, card, logo)
  const svg = await satori(tree as never, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: fontsFor(design.font),
  })
  return new Uint8Array(new Resvg(svg).render().asPng())
}
