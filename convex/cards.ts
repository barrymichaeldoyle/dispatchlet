'use node'

import { v } from 'convex/values'
import { internalAction } from './_generated/server'
import { renderCard } from './lib/card'
import { cardDesignValidator, cardRenderValidator, themeNamed } from './lib/cardDesign'

/** A headline card as PNG bytes, for networks that need an image (Instagram) and for previews. */
export const render = internalAction({
  args: {
    design: cardDesignValidator,
    content: cardRenderValidator,
  },
  returns: v.bytes(),
  handler: async (ctx, { design, content }) => {
    let logo: string | undefined
    if (design.logo) {
      const blob = await ctx.storage.get(design.logo)
      if (blob)
        logo = `data:${blob.type || 'image/png'};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`
    }
    const png = await renderCard(design, themeNamed(design, content.theme), content, logo)
    return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
  },
})
