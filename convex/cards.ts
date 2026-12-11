'use node'

import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { renderCard } from './lib/card'

/** A story's headline card as PNG bytes, for networks that need an image (Instagram). */
export const render = internalAction({
  args: { title: v.string(), source: v.string() },
  returns: v.bytes(),
  handler: async (_ctx, story) => {
    const png = await renderCard(story)
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
  },
})
