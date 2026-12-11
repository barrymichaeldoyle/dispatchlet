import { z } from 'zod'
import type { Playbook } from '../playbook'
import { SERVICE_NAMES } from '../playbook'
import type { Service } from './setup'
import { yearsSince, type Candidate } from './research'
import { CARD_LAYOUT_NAMES, LIMITS, MAX_FACT_SLIDES, type CardDesign } from '../cardDesign'

/** What each service accepts. X is 280 unless the channel is Premium; Mastodon servers vary. */
export const SERVICE_LIMITS: Record<
  Service,
  {
    maxLength: number
    threads: boolean
    linkCard: boolean
    /** Links are not clickable here (Instagram), so the post names its source and has no link. */
    noLink?: boolean
  }
> = {
  twitter: { maxLength: 280, threads: true, linkCard: false },
  linkedin: { maxLength: 3000, threads: false, linkCard: true },
  threads: { maxLength: 500, threads: true, linkCard: true },
  bluesky: { maxLength: 300, threads: true, linkCard: true },
  mastodon: { maxLength: 500, threads: true, linkCard: false },
  // Facebook allows far more, but a news post past a few paragraphs is folded away unread.
  facebook: { maxLength: 2000, threads: false, linkCard: true },
  // The caption under a headline card. Instagram allows 2,200.
  instagram: { maxLength: 2200, threads: false, linkCard: false, noLink: true },
}

export type TargetChannel = {
  channelId: string
  service: Service
  name: string
  /** The channel's own limit when Buffer reports one (Premium X, a Mastodon server). */
  maxLength: number | null
  /** Its posts carry the headline card. On a text network the image takes the link card's place. */
  card?: boolean
}

/**
 * Where a channel's posts put the story's link: in a link card, after the text, or nowhere
 * (Instagram, where links are dead text). A headline card replaces the link card, so a post with
 * one has its link after the text.
 */
export function linkMode(
  channel: Pick<TargetChannel, 'service' | 'card'>,
): 'card' | 'text' | 'none' {
  const limits = SERVICE_LIMITS[channel.service]
  if (limits.noLink) return 'none'
  return limits.linkCard && !channel.card ? 'card' : 'text'
}

export const PostDraft = z.object({
  storyUrl: z.string().describe("The story's canonicalUrl, exactly as given"),
  channelId: z.string().describe('The channel id, exactly as given'),
  text: z.string().describe('The post. For a thread, the first part.'),
  thread: z.array(z.string()).nullable().describe('The remaining parts of a thread, or null'),
  linkAttachment: z
    .object({ url: z.string(), title: z.string(), description: z.string() })
    .nullable()
    .describe('A link card for channels that show one, or null'),
  card: z
    .object({
      label: z.string().nullable(),
      headline: z.string(),
      highlight: z.string().nullable(),
      theme: z.string().nullable(),
      facts: z
        .array(z.string())
        .nullable()
        .optional()
        .describe('Slides after the headline when the card is a carousel; null otherwise'),
    })
    .nullable()
    .optional()
    .describe('The headline card, only for channels posted under one; null elsewhere'),
})
export type PostDraft = z.infer<typeof PostDraft>

export const WriteResult = z.object({ posts: z.array(PostDraft) })
export type WriteResult = z.infer<typeof WriteResult>

export const WRITE_SYSTEM = `You are the writer of Dispatchlet, a scheduled agent that turns researched stories into social posts for the user's Buffer channels. Nobody edits what you write before it is saved, so it must be ready as it is.

Rules:
- Write one post per story per channel, in the voice and format the playbook gives for that channel.
- Count characters. Each post, and each thread part, must fit the limit given for its channel, and the brief gives a target below it: write to the target, not to the limit. A post that stops early is fine; one that runs over is thrown away. When a story will not fit, cut words, not facts.
- Only state what is in the story's key facts and summary. Never add numbers, names, quotes or dates that are not there. Never speculate.
- If you credit a source ("per X", "X reports", "according to X"), credit the outlet whose link goes with the post, given as "link outlet". Readers check the credit against the link. Name another outlet only alongside it, as in "Al Jazeera, citing Reuters", and only when the key facts say so.
- Lead with what happened, not with who reported it. Join a credit to the end of the main sentence, as in "Zehnder will leave Audi at the end of 2026, The Race reports.", not as a sentence of its own. Never open a post with "Per". Call the outlet by its usual name (BBC Sport, The Race, Google) rather than its web address when you know it.
- Read each post back once as a reader would, and fix anything clumsy: tense, a missing word, a sentence that tries to do too much.
- Use a thread only on channels that allow one, and only when the story needs more than one post. Most do not.
- Never put a URL in the text. On channels that show a link card, give a linkAttachment. On the others the story's link is added after your text by the system, and the limit you are given already allows for it.
- No hashtags unless the playbook allows them. No emoji unless the playbook allows them. No exclamation marks. Plain words. Never say "exciting", "game-changer", "heartwarming" or the like.
- Write every post, even when several stories go to the same channel.`

const URL_PATTERN = /https?:\/\/\S+/g
/** X wraps every link in t.co, so a URL counts as 23 characters there whatever its length. */
const X_LINK_LENGTH = 23

/** How many characters a service will count the text as. */
export function measuredLength(text: string, service: Service): number {
  if (service === 'twitter') return [...text.replace(URL_PATTERN, 'x'.repeat(X_LINK_LENGTH))].length
  return [...text].length
}

/** A link on X counts as 23 plus the blank line before it; other services count it as written. */
const LINK_ALLOWANCE = 2 + X_LINK_LENGTH

/** The limit for the writer's own text: the channel's, less room for the link the system adds. */
export function textLimitFor(channel: TargetChannel, playbook: Playbook): number {
  const limit = limitFor(channel, playbook)
  return linkMode(channel) === 'text' ? limit - LINK_ALLOWANCE : limit
}

/** What the writer aims for: well under the limit, since the models overshoot a target by about a tenth. */
export function targetFor(channel: TargetChannel, playbook: Playbook): number {
  return Math.max(80, Math.round(textLimitFor(channel, playbook) * 0.75))
}

/** Adds the story's link after the text on channels that have no link card, unless it is there. */
export function withLink(post: PostDraft, channel: TargetChannel): PostDraft {
  if (linkMode(channel) !== 'text') return post
  const parts = [post.text, ...(post.thread ?? [])]
  if (parts.some((p) => p.includes(post.storyUrl))) return post
  if (post.thread?.length)
    return {
      ...post,
      thread: [...post.thread.slice(0, -1), `${post.thread.at(-1)}\n\n${post.storyUrl}`],
    }
  return { ...post, text: `${post.text.trimEnd()}\n\n${post.storyUrl}` }
}

/** The limit a channel's posts must fit. The playbook may tighten it, never loosen it. */
export function limitFor(channel: TargetChannel, playbook: Playbook): number {
  const base = channel.maxLength ?? SERVICE_LIMITS[channel.service].maxLength
  const format = playbook.formats.find((f) => f.service === channel.service)
  return format?.maxLength ? Math.min(base, format.maxLength) : base
}

/** A sent post that did well, given to the writer as an example of what this audience likes. */
export type ProvenPost = { service: string; text: string; engagements: number; views: number }

type Metric = { type: string; value: number; unit?: string }

/**
 * Numbers that are not someone acting on the post: views, viewers, reach, watch time, rates and
 * follower counts, in Buffer's normalized metric names (impressions, views, viewers, reach,
 * engagementRate, averageTimeWatched, totalTimeWatched) and the older snake_case ones.
 */
const PASSIVE = /impression|view|reach|rate|follower|percent|watched|time|postCount/i
/** A count of people who saw the post, once per sighting. */
const VIEWS = /^(impressions?|views?)(_count)?$/i
/** Whether a metric is a plain count, so a percentage is never added to likes. */
const isCount = (m: Metric) => !m.unit || m.unit === 'count'

/**
 * The best of an automation's sent posts by interactions (likes, replies, reposts, clicks and
 * the like), with views to break ties. Needs at least `min` posts with metrics, so one lucky
 * post is not taken as a pattern.
 */
export function provenPosts(
  posts: { service: string; text: string; metrics?: Metric[] }[],
  { take = 3, min = 3 } = {},
): ProvenPost[] {
  const scored = posts
    .filter((p) => p.metrics?.length)
    .map((p) => ({
      service: p.service,
      text: p.text,
      engagements: p
        .metrics!.filter((m) => isCount(m) && !PASSIVE.test(m.type))
        .reduce((s, m) => s + m.value, 0),
      views: p.metrics!.filter((m) => VIEWS.test(m.type)).reduce((s, m) => s + m.value, 0),
    }))
  if (scored.length < min) return []
  return scored
    .filter((p) => p.engagements > 0 || p.views > 0)
    .sort((a, b) => b.engagements - a.engagements || b.views - a.views)
    .slice(0, take)
}

export function writeUserMessage(
  playbook: Playbook,
  stories: Candidate[],
  channels: TargetChannel[],
  proven: ProvenPost[] = [],
  /** A planned batch: when each story's posts go out, by canonical URL. */
  schedule?: { timezone: string; at: Map<string, number> },
  /** How the automation's headline cards look, for channels posted under one. */
  cards?: CardDesign,
): string {
  const lines = [
    `Playbook: ${playbook.name}`,
    `About: ${playbook.about}`,
    '',
    'Voice:',
    playbook.voice.tone,
  ]
  if (playbook.voice.notes) lines.push(playbook.voice.notes)
  if (playbook.voice.avoidSaying.length)
    lines.push(`Never use these words: ${playbook.voice.avoidSaying.join(', ')}.`)
  lines.push(
    `Emoji: ${playbook.voice.emoji}. Hashtags: ${playbook.voice.hashtags}.`,
    '',
    'Channels:',
  )
  for (const c of channels) {
    const format = playbook.formats.find((f) => f.service === c.service)
    const limits = SERVICE_LIMITS[c.service]
    const link = linkMode(c)
    const bits = [
      `- channelId ${c.channelId}: ${SERVICE_NAMES[c.service]} (${c.name}). Your text may be ${textLimitFor(c, playbook)} characters at most; aim for ${targetFor(c, playbook)}.`,
      limits.threads && format?.thread ? 'Threads allowed.' : 'No threads.',
      link === 'none'
        ? 'Posted with an image of the headline. Links do not work here, so never include one; name the source in the text.'
        : link === 'card'
          ? 'Shows a link card.'
          : c.card
            ? 'Posted with an image of the headline, so no link card; the link is added after your text.'
            : 'No link card; the link is added after your text.',
    ]
    if (format?.style) bits.push(`Style: ${format.style}`)
    if (format?.linkBack) bits.push(`Link: ${format.linkBack}`)
    lines.push(bits.join(' '))
  }
  lines.push('', 'Stories:')
  stories.forEach((s, i) => {
    lines.push(
      `${i + 1}. ${s.title}`,
      `   canonicalUrl: ${s.canonicalUrl}`,
      `   source: ${s.source}, published ${s.publishedAt}`,
      `   link outlet: ${linkHost(s.canonicalUrl) ?? s.source}`,
      `   summary: ${s.summary}`,
      `   why it matters: ${s.whyItMatters}`,
      `   key facts: ${s.keyFacts.map((f) => `• ${f}`).join(' ')}`,
    )
    if (s.eventDate) lines.push(`   event date: ${s.eventDate}`)
    if (s.eventDate && s.forDate)
      lines.push(
        `   anniversary: posted on ${s.forDate}, ${yearsSince(s.eventDate, s.forDate)} years after the event. You may state this.`,
      )
    const at = schedule?.at.get(s.canonicalUrl)
    if (at)
      lines.push(
        `   posts on: ${new Date(at).toLocaleString('en-GB', { timeZone: schedule!.timezone, dateStyle: 'full', timeStyle: 'short' })}`,
      )
  })
  if (stories.some((st) => st.eventDate))
    lines.push(
      '',
      'Some stories are history, not news: write them in the past tense, give the event date where it helps, and never present them as new.',
    )
  if (schedule)
    lines.push(
      '',
      'These posts are scheduled ahead, each on its own day. Write each so it reads correctly when it goes out: no "today", "this morning", "just now" or "breaking", and give dates rather than relative days where timing matters.',
    )
  if (proven.length) {
    lines.push(
      '',
      'Posts from this account that did well with its audience, best first. Learn from what worked, such as the angle, the opening line and the length. Do not copy them, and do not reuse their facts:',
    )
    for (const p of proven)
      lines.push(
        `- ${SERVICE_NAMES[p.service as Service] ?? p.service}, ${p.engagements} interactions${p.views ? `, ${p.views} views` : ''}: "${p.text.replaceAll('\n', ' ')}"`,
      )
  }
  if (cards && channels.some((c) => c.card || SERVICE_LIMITS[c.service].noLink))
    lines.push('', ...cardBrief(cards))
  lines.push('', `Write ${stories.length * channels.length} posts: every story for every channel.`)
  return lines.join('\n')
}

/** What the writer is told about the headline card, by layout, with the themes to choose from. */
export function cardBrief(design: CardDesign): string[] {
  const layout = CARD_LAYOUT_NAMES[design.layout].name
  const lines = [
    `Headline cards: posts on channels "posted with an image of the headline" also need \`card\`; give null for every other channel. The card's layout is ${layout}.`,
    `- headline: what happened, at most ${LIMITS.headline} characters and best under 80. Shorter and punchier than the story's title, with the same facts and nothing added.`,
  ]
  if (design.layout === 'band')
    lines.push(
      `- label: a one- or two-word kicker for the band, such as Qualifying, Transfer, Results or Breaking, at most ${LIMITS.label} characters.`,
    )
  else if (design.layout === 'quote')
    lines.push(
      '- headline: when the key facts hold a direct quote, the quote exactly as given there, without quotation marks; otherwise a headline.',
      '- label: the name of the person quoted, or null when the headline is not a quote.',
    )
  else lines.push('- label: null.')
  lines.push(
    design.layout === 'number'
      ? `- highlight: the one figure the story turns on, copied exactly from the key facts, such as P1, 0.084s or £2bn, at most ${LIMITS.highlight} characters; null when there is none.`
      : '- highlight: null.',
  )
  lines.push(
    design.carousel
      ? `- facts: the card is a carousel, so give 2 or ${MAX_FACT_SLIDES} slides to follow the headline. Each is one fact from the key facts, as one sentence of at most ${LIMITS.fact} characters, with nothing added and in the order a reader needs them. Do not repeat the headline. Give fewer, or none, when the key facts do not hold more.`
      : '- facts: null.',
  )
  if (design.themes.length > 1) {
    lines.push(
      '- theme: the name of the theme that fits the story, from this list, or null when none clearly does:',
    )
    for (const t of design.themes) lines.push(`  - ${t.name}: ${t.when || 'no description'}`)
  } else lines.push('- theme: null.')
  return lines
}

/** The host of a story's link without www, such as aljazeera.com, or null if it is not a URL. */
export function linkHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Letters and digits only, lower-cased: "The Race" and the-race.com both become "therace". */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Second-level labels that are not the outlet's name, so bbc.co.uk compares as bbc. */
const NOT_A_NAME = new Set(['co', 'com', 'org', 'net', 'gov', 'ac'])

/** Names an outlet goes by that its domain does not spell. */
const ALIASES: Record<string, string[]> = {
  formula1: ['f1', 'formula1', 'formulaone'],
  apnews: ['ap', 'associatedpress'],
  nytimes: ['newyorktimes', 'nyt'],
  theguardian: ['guardian'],
  ft: ['financialtimes'],
  wsj: ['wallstreetjournal'],
}

/** The outlet's own label in a host: aljazeera for aljazeera.com, bbc for bbc.co.uk. */
function siteName(host: string): string {
  const labels = host.split('.').filter((l) => !NOT_A_NAME.has(l))
  return squash(labels.at(-2) ?? labels[0] ?? host) || '\u0000'
}

/** Whether an outlet's name refers to the site at this host. */
export function nameMatchesHost(name: string, host: string): boolean {
  const n = squash(name.replace(/^the\s+/i, ''))
  if (!n) return true
  const labels = host.split('.').filter((l) => !NOT_A_NAME.has(l))
  const site = squash(labels.at(-2) ?? labels[0] ?? host)
  const whole = squash(host)
  const known = ALIASES[site] ?? []
  return (
    whole.includes(n) ||
    n.includes(site) ||
    site.includes(n) ||
    known.includes(n) ||
    known.some((a) => n.startsWith(a))
  )
}

/** Words that start "X reported" or "X wrote" without being anyone's name. */
const NOT_AN_OUTLET = new Set([
  'as',
  'it',
  'he',
  'she',
  'they',
  'we',
  'this',
  'that',
  'the',
  'who',
  'which',
  'also',
  'earlier',
  'previously',
  'later',
])

/**
 * The outlets a post credits: "per X", "according to X", "X reports", "X reported", "via X".
 * Not "X said": that is how a post quotes a team or a driver, not an outlet.
 * X is a run of capitalised words (and digits, as in PlanetF1). Conservative on purpose: a false
 * match costs a rewrite.
 */
export function creditedOutlets(text: string): string[] {
  // A word may carry a domain ending (Motorsport.com) but a full stop ends the name.
  const word = String.raw`[\w&'-]*(?:\.[a-z]{2,})*`
  // An outlet's name (Capitalised words), or its domain written out (formula1.com).
  const proper = String.raw`(?:The\s+)?[A-Z]${word}(?:\s+[A-Z0-9]${word}){0,3}`
  const domain = String.raw`[a-z0-9][a-z0-9-]*(?:\.[a-z]{2,})+`
  const name = `(${proper}|${domain})`
  const patterns = [
    new RegExp(
      String.raw`\b(?:[Pp]er|[Aa]ccording to|[Vv]ia|[Cc]iting|[Rr]eported by|[Tt]old)\s+${name}`,
      'g',
    ),
    new RegExp(String.raw`${name}\s+(?:reports|reported|writes|wrote|has learned)\b`, 'g'),
  ]
  const out: string[] = []
  for (const p of patterns)
    for (const m of text.matchAll(p)) {
      const found = m[1]!.replace(/[.,]$/, '')
      if (!NOT_AN_OUTLET.has(found.toLowerCase())) out.push(found)
    }
  return out
}

export type Checked = { ok: true; post: PostDraft } | { ok: false; post: PostDraft; reason: string }

/** The checks a post must pass before it reaches Buffer, with the reason the run log shows. */
export function checkPost(
  post: PostDraft,
  channel: TargetChannel,
  playbook: Playbook,
  storyUrls: Set<string>,
): Checked {
  const limit = limitFor(channel, playbook)
  const limits = SERVICE_LIMITS[channel.service]
  const format = playbook.formats.find((f) => f.service === channel.service)
  if (!storyUrls.has(post.storyUrl))
    return { ok: false, post, reason: 'The post is for a story that was not in the run.' }
  if (!post.text.trim()) return { ok: false, post, reason: 'The post was empty.' }
  const parts = [post.text, ...(post.thread ?? [])]
  const long = parts.find((p) => measuredLength(p, channel.service) > limit)
  if (long)
    return {
      ok: false,
      post,
      reason: `Too long for ${SERVICE_NAMES[channel.service]}: ${measuredLength(long, channel.service)} characters, the limit is ${limit}.`,
    }
  if (post.thread?.length && !(limits.threads && format?.thread))
    return { ok: false, post, reason: `Threads are not allowed on ${channel.name}.` }
  // The only link a post may carry is its story's: anything else came from the model or a page it read.
  const strayUrl = parts
    .flatMap((p) => p.match(URL_PATTERN) ?? [])
    .find((u) => u.replace(/[.,;:!?)]+$/, '') !== post.storyUrl)
  if (strayUrl)
    return { ok: false, post, reason: `It links to ${strayUrl}, which is not the story's link.` }
  if (post.linkAttachment && linkMode(channel) !== 'card') post = { ...post, linkAttachment: null }
  // A link in an Instagram caption is dead text, so the story's own link is taken out.
  if (limits.noLink && /https?:\/\//.test(post.text))
    post = {
      ...post,
      text: post.text
        .replace(URL_PATTERN, '')
        .replace(/[ \t]+\n/g, '\n')
        .trim(),
    }
  if (post.linkAttachment && post.linkAttachment.url !== post.storyUrl)
    post = { ...post, linkAttachment: { ...post.linkAttachment, url: post.storyUrl } }
  if (playbook.voice.hashtags === 'none' && /(^|\s)#\w/.test(parts.join(' ')))
    return { ok: false, post, reason: 'It used a hashtag and the playbook says none.' }
  // A credit that names an outlet must name the one whose link goes with the post.
  const host = linkHost(post.storyUrl)
  const prose = parts.map((p) => p.replace(URL_PATTERN, '')).join(' ')
  const credits = creditedOutlets(prose)
  // Naming the link's outlet anywhere is enough: "Al Jazeera, citing Reuters" credits both.
  const namesLinkOutlet = squash(prose).includes(siteName(host ?? ''))
  if (host && credits.length && !namesLinkOutlet && !credits.some((c) => nameMatchesHost(c, host)))
    return {
      ok: false,
      post,
      reason: `It credits ${credits[0]} but the link is to ${host}. Credit the outlet of the link.`,
    }
  return { ok: true, post }
}

/** A second, narrower ask for the posts that missed their limit: same posts, cut to fit. */
export function repairUserMessage(
  failed: {
    post: PostDraft
    channel: TargetChannel
    limit: number
    reason: string
    over: number
  }[],
): string {
  const lines = [
    'These posts did not pass. Rewrite each one so it does, keeping the facts. Do not include a URL; the link is added after your text. Return only these posts, with the same storyUrl and channelId.',
    '',
  ]
  failed.forEach((f, i) => {
    lines.push(
      `${i + 1}. channelId ${f.channel.channelId} (${SERVICE_NAMES[f.channel.service]}). Your text may be ${f.limit} characters at most; write it in ${Math.min(Math.round(f.limit * 0.75), Math.max(80, f.limit - f.over - 40))} or fewer${f.over > 0 ? `, since this one is ${f.over} over` : ''}. Drop a sentence rather than trim words. Problem: ${f.reason}`,
      `   storyUrl: ${f.post.storyUrl}`,
      `   text: ${f.post.text}`,
      ...(f.post.thread?.length ? [`   thread: ${f.post.thread.join(' || ')}`] : []),
    )
  })
  return lines.join('\n')
}

/** Strips the link the system adds, so a post can go back to the writer as it wrote it. */
export function withoutLink(post: PostDraft): PostDraft {
  const escaped = post.storyUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const strip = (t: string) => t.replace(new RegExp(`\\s*${escaped}\\s*$`), '')
  return {
    ...post,
    text: strip(post.text),
    thread: post.thread ? post.thread.map(strip) : post.thread,
  }
}

/** How far a post's longest part is over its channel's limit, in characters, or 0. */
export function overBy(post: PostDraft, channel: TargetChannel, playbook: Playbook): number {
  const limit = limitFor(channel, playbook)
  return Math.max(
    0,
    ...[post.text, ...(post.thread ?? [])].map((p) => measuredLength(p, channel.service) - limit),
  )
}

/**
 * A post over its limit with its last sentences dropped until it fits, or null when even the
 * first sentence is too long. The writer is told to drop a sentence rather than trim words, and
 * it often overshoots again on a rewrite, so the server does that cut itself first. Thread posts
 * are left to the writer.
 */
export function trimToFit(
  post: PostDraft,
  channel: TargetChannel,
  playbook: Playbook,
): PostDraft | null {
  if (post.thread?.length) return null
  const bare = withoutLink(post)
  const limit = textLimitFor(channel, playbook)
  const sentences = bare.text.trim().match(/[^.!?]+(?:[.!?]+["'’”)]*|$)\s*/g) ?? []
  for (let keep = sentences.length - 1; keep >= 1; keep--) {
    const text = sentences.slice(0, keep).join('').trim()
    // A cut that keeps less than half the post has lost the story, not just a detail.
    if (text.length < bare.text.length / 2) return null
    if (measuredLength(text, channel.service) <= limit) return withLink({ ...bare, text }, channel)
  }
  return null
}
