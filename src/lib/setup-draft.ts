import { z } from 'zod'

const answersSchema = z.object({
  research: z.string().max(50_000),
  channelIds: z.array(z.string()).max(1000),
  avoid: z.string().max(50_000),
  sources: z.string().max(50_000),
  onlyTheseSources: z.boolean(),
  preset: z.enum(['daily', 'weekly']),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  weekday: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
  maxStories: z.number().int().min(1).max(3),
  postingMode: z.enum(['draft', 'queue']),
})
export type SetupAnswers = z.infer<typeof answersSchema>
export const START_ANSWERS: SetupAnswers = {
  research: '',
  channelIds: [],
  avoid: '',
  sources: '',
  onlyTheseSources: false,
  preset: 'daily',
  time: '08:00',
  weekday: 'mon',
  maxStories: 1,
  postingMode: 'draft',
}
const draftSchema = z.object({
  version: z.literal(1),
  savedAt: z.number(),
  answers: answersSchema,
  index: z.number().int().min(0).max(7),
  touched: z.array(answersSchema.keyof()),
})
export type SetupDraft = z.infer<typeof draftSchema>
const KEEP_MS = 7 * 86_400_000
const keyFor = (account: string) => `dispatchlet:setup:${account}`

export function readSetupDraft(account: string): SetupDraft | null {
  try {
    const parsed = draftSchema.safeParse(
      JSON.parse(localStorage.getItem(keyFor(account)) ?? 'null'),
    )
    if (
      !parsed.success ||
      Date.now() - parsed.data.savedAt > KEEP_MS ||
      parsed.data.savedAt > Date.now() + 60_000
    ) {
      localStorage.removeItem(keyFor(account))
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

/** Returns false when storage is disabled or full, so the UI cannot promise a saved draft. */
export function saveSetupDraft(
  account: string,
  draft: Omit<SetupDraft, 'version' | 'savedAt'>,
): boolean {
  try {
    localStorage.setItem(
      keyFor(account),
      JSON.stringify({ ...draft, version: 1, savedAt: Date.now() }),
    )
    return true
  } catch {
    return false
  }
}

export function clearSetupDraft(account: string): boolean {
  try {
    localStorage.removeItem(keyFor(account))
    return true
  } catch {
    return false
  }
}
