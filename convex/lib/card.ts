'use node'

import { Resvg } from '@resvg/resvg-js'
import satori from 'satori'
import { REGULAR, REGULAR_EXT, SEMIBOLD, SEMIBOLD_EXT } from './cardFonts'

/**
 * Headline cards: the image Dispatchlet puts on posts for networks that need one (Instagram).
 * The story's headline and source on a plain card, so no publisher's photo is reposted.
 * Node only: run from a 'use node' action.
 */

export const CARD_WIDTH = 1080
/** 4:5, the tallest shape Instagram shows in the feed without cropping. */
export const CARD_HEIGHT = 1350

const PAPER = '#f4f4f1'
const INK = '#1a1a1a'
const MUTED = '#6a6a66'
const PINE = '#0f6e56'

type CardFont = { name: string; data: Buffer; weight: 400 | 600; style: 'normal' }
let fonts: CardFont[] | null = null
const font = (data: string, weight: 400 | 600): CardFont => ({
  name: 'Schibsted Grotesk',
  data: Buffer.from(data, 'base64'),
  weight,
  style: 'normal',
})
function loadFonts(): CardFont[] {
  if (fonts) return fonts
  fonts = [font(REGULAR, 400), font(SEMIBOLD, 600), font(REGULAR_EXT, 400), font(SEMIBOLD_EXT, 600)]
  return fonts
}

/** Longer headlines get smaller type, so every one fits without being cut. */
export function headlineSize(title: string): number {
  const n = [...title].length
  if (n <= 50) return 96
  if (n <= 80) return 84
  if (n <= 120) return 72
  if (n <= 160) return 62
  return 54
}

/** At most 200 characters, cut at a word with an ellipsis. */
export function cardHeadline(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim()
  if ([...clean].length <= 200) return clean
  const cut = [...clean].slice(0, 199).join('')
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 150)).trimEnd()}…`
}

type Node = { type: string; props: Record<string, unknown> }
const el = (type: string, style: Record<string, unknown>, children?: unknown): Node => ({
  type,
  props: { style, children },
})

/** A PNG of the card for one story. */
export async function renderCard(story: { title: string; source: string }): Promise<Uint8Array> {
  const headline = cardHeadline(story.title)
  const inner = CARD_WIDTH - 2 * 88
  // Satori adds padding outside width and height, so the box is the card less its padding.
  const tree = el(
    'div',
    {
      width: inner,
      height: CARD_HEIGHT - 2 * 96,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      background: PAPER,
      padding: '96px 88px',
      fontFamily: 'Schibsted Grotesk',
    },
    [
      el('div', { display: 'flex', width: 120, height: 12, background: PINE }),
      el('div', { display: 'flex', flexDirection: 'column', width: inner }, [
        el(
          'div',
          {
            display: 'flex',
            width: inner,
            fontSize: headlineSize(headline),
            fontWeight: 600,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
            color: INK,
          },
          headline,
        ),
        el(
          'div',
          {
            display: 'flex',
            width: inner,
            marginTop: 56,
            paddingTop: 32,
            borderTop: `2px solid ${PINE}`,
            fontSize: 40,
            fontWeight: 400,
            color: MUTED,
          },
          story.source.trim().slice(0, 60) || ' ',
        ),
      ]),
    ],
  )
  const svg = await satori(tree as never, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    fonts: loadFonts(),
  })
  return new Uint8Array(new Resvg(svg).render().asPng())
}
