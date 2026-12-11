import { z } from 'zod'
import { contrast, inkOn, LIMITS, MAX_THEMES, type CardTheme } from '../cardDesign'

/** Card themes suggested from a playbook, for the person to review before saving. */

export const ThemeSuggestion = z.object({
  themes: z
    .array(
      z.object({
        name: z.string(),
        when: z.string(),
        keywords: z.array(z.string()),
        background: z.string().describe('#rrggbb'),
        text: z.string().describe('#rrggbb'),
        accent: z.string().describe('#rrggbb'),
      }),
    )
    .describe('The default theme first, then one per subject'),
})

export const THEMES_SYSTEM = `You design colour themes for the headline cards a social account posts under its stories: a background, a text colour and an accent (a rule, a band or a big number).

Rules:
- The first theme is "Default", for any story: calm, legible colours that suit the account's subject. Its "when" is "Any story no other theme fits." and it has no keywords.
- Then, when the account's stories fall into subjects with strong, well-known colours (sports teams, clubs, brands, parties, countries, products), one theme per subject the account covers most, at most ${MAX_THEMES - 1}, in that subject's real colours. Name each after its subject.
- When the subject has no such colours, give two to four themes by kind of story instead (for example Breaking, Analysis, Results), in colours that fit the account.
- "when" says in one sentence which stories get the theme, as the writer will read it.
- Keywords are words that identify the subject when a story mentions them: its name, people, places and products, up to ${LIMITS.keywords}, each a word or short name a headline would use. Never generic words a story about another subject could contain. A keyword belongs to one theme only: a person who moved between subjects, such as a driver who raced for two teams, goes in neither theme's keywords.
- Colours are #rrggbb. Text must read clearly on the background: a contrast of 4.5:1 or more.
- Colours only: never suggest logos.`

function hex(s: string, fallback: string): string {
  const t = s.trim().toLowerCase()
  return /^#[0-9a-f]{6}$/.test(t) ? t : fallback
}

/** The suggestion made safe to show: real colours, readable text, sensible lengths, no repeats. */
export function cleanSuggestion(themes: z.infer<typeof ThemeSuggestion>['themes']): CardTheme[] {
  const seen = new Set<string>()
  const out: CardTheme[] = []
  for (const t of themes) {
    const name = t.name.trim().slice(0, LIMITS.themeName)
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const background = hex(t.background, '#f4f4f1')
    let text = hex(t.text, '#1a1a1a')
    if (contrast(text, background) < 4.5) text = inkOn(background)
    out.push({
      name,
      when: t.when.trim().slice(0, LIMITS.when),
      keywords: [...new Set(t.keywords.map((k) => k.trim()).filter(Boolean))]
        .filter((k) => k.length <= LIMITS.keyword)
        .slice(0, LIMITS.keywords),
      background,
      text,
      accent: hex(t.accent, text),
    })
    if (out.length === MAX_THEMES) break
  }
  if (out[0]) out[0] = { ...out[0], keywords: [] }
  // A keyword in two themes would pick whichever comes first, so it picks neither.
  const counts = new Map<string, number>()
  for (const t of out)
    for (const k of new Set(t.keywords.map((x) => x.toLowerCase())))
      counts.set(k, (counts.get(k) ?? 0) + 1)
  return out.map((t) => ({
    ...t,
    keywords: t.keywords.filter((k) => counts.get(k.toLowerCase()) === 1),
  }))
}
