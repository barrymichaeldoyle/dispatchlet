import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import { action } from './_generated/server'
import { anthropicClient, callStructured, modelFor } from './lib/ai/client'
import { cleanSuggestion, ThemeSuggestion, THEMES_SYSTEM } from './lib/ai/themes'
import type { CardTheme } from './lib/cardDesign'
import { keyFor } from './users'

/**
 * Suggests card themes from the automation's playbook, such as one per F1 team in its colours.
 * Nothing is saved: the Card tab shows them for the person to change and save. Ten a day each.
 */
export const suggest = action({
  args: { id: v.id('automations') },
  returns: v.array(
    v.object({
      name: v.string(),
      when: v.string(),
      keywords: v.array(v.string()),
      background: v.string(),
      text: v.string(),
      accent: v.string(),
    }),
  ),
  handler: async (ctx, { id }): Promise<CardTheme[]> => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new ConvexError('Not signed in')
    const { user, usesOwnKey, brief } = await ctx.runMutation(
      internal.automations.themeSuggestionContext,
      { userId, id },
    )
    // Their own key when they have one, as for runs.
    const client = anthropicClient(usesOwnKey ? await keyFor(user) : undefined)
    const { output } = await callStructured(client, {
      model: modelFor('reparse'),
      effort: 'low',
      maxTokens: 4000,
      system: THEMES_SYSTEM,
      user: brief,
      schema: ThemeSuggestion,
    })
    const themes = output ? cleanSuggestion(output.themes) : []
    if (!themes.length) throw new ConvexError('No themes came back. Try again.')
    return themes
  },
})
