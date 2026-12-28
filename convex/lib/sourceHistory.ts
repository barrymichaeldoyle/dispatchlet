import { canonicalUrl } from './dedupe'
import type { Playbook } from './playbook'
import { SOURCE_FAILURES, SOURCE_FAILURES_TO_FLAG, type ToolEvent } from './runLog'

/**
 * What earlier runs of an automation opened, so the next one does not spend its few page opens on
 * the same articles and dead pages while other sources in the playbook go unread.
 */

/** A page a run opened, or tried to. */
export type OpenedPage = { url: string; failed: boolean }

/** How much history counts. Past this a failing page gets another try. */
export const HISTORY_RUNS = 20
export const HISTORY_MS = 15 * 86_400_000

/** At most this many passed-over articles go in the brief, newest first. */
const PASSED_OVER_SHOWN = 40
/** Sources a run is told to open because earlier ones did not get to them. */
const DUE_SOURCES = 2

export type PastRun = {
  /** Judged with the playbook this run uses. An edited playbook may want what the old one refused. */
  samePlaybook: boolean
  /** Reached its end. A run that broke may never have judged what it read. */
  finished: boolean
  opened: OpenedPage[]
  stories: { url: string; decision: string }[]
}

export type SourceHistory = {
  /** Articles read and not used, newest first. */
  passedOver: string[]
  /** Playbook source URLs that failed on each of their last few tries. */
  failing: string[]
  /** Playbook source URLs to open this time, longest unread first. */
  due: string[]
}

/** The pages worth remembering from a run. A refused guess or a spent budget says nothing of a page. */
export function openedPages(events: ToolEvent[]): OpenedPage[] {
  return events
    .filter((e) => e.tool === 'web_fetch' && (!e.error || SOURCE_FAILURES.has(e.error)))
    .map((e) => ({ url: canonicalUrl(e.input), failed: Boolean(e.error) }))
}

/**
 * Whether a URL looks like one article rather than a listing, whose contents change. Judged by a
 * headline-like last segment, so an unclear page counts as a listing and stays open to later runs.
 */
export function looksLikeArticle(url: string): boolean {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? ''
    return last.split('-').filter(Boolean).length >= 3 || /\d{5,}/.test(last)
  } catch {
    return false
  }
}

/** Reads the history out of past runs, newest first. */
export function sourceHistory(sources: Playbook['sources'], runs: PastRun[]): SourceHistory {
  const pages = sources.flatMap((s) =>
    s.url ? [{ url: s.url, key: canonicalUrl(s.url), priority: s.priority }] : [],
  )
  const sourceKeys = new Set(pages.map((p) => p.key))

  const failing = pages.filter(({ key }) => {
    const tries = runs.flatMap((r) => r.opened.filter((o) => o.url === key)).map((o) => o.failed)
    const recent = tries.slice(0, SOURCE_FAILURES_TO_FLAG)
    return recent.length === SOURCE_FAILURES_TO_FLAG && recent.every(Boolean)
  })
  const failingKeys = new Set(failing.map((p) => p.key))

  // How many runs ago each source was last read; never read sorts as the longest.
  const lastRead = (key: string) => {
    const i = runs.findIndex((r) => r.opened.some((o) => o.url === key && !o.failed))
    return i === -1 ? Infinity : i
  }
  const due = pages
    .filter((p) => p.priority !== 'high' && !failingKeys.has(p.key))
    .map((p) => ({ url: p.url, age: lastRead(p.key) }))
    // oxlint-disable-next-line unicorn/no-array-sort -- map just made this copy
    .sort((a, b) => (a.age === b.age ? 0 : b.age - a.age))
    .slice(0, DUE_SOURCES)
    .map((p) => p.url)

  // A story that was good enough (kept, picked on a dry run, or over the limit) may still be wanted.
  const wanted = new Set(
    runs.flatMap((r) =>
      r.stories
        .filter((s) => ['kept', 'dry', 'skipped_limit'].includes(s.decision))
        .map((s) => canonicalUrl(s.url)),
    ),
  )
  const passedOver = [
    ...new Set(
      runs
        .filter((r) => r.samePlaybook && r.finished)
        .flatMap((r) => [
          ...r.stories.filter((s) => s.decision === 'skipped_quality').map((s) => s.url),
          ...r.opened.filter((o) => !o.failed && looksLikeArticle(o.url)).map((o) => o.url),
        ])
        .map(canonicalUrl),
    ),
  ]
    .filter((url) => !wanted.has(url) && !sourceKeys.has(url))
    .slice(0, PASSED_OVER_SHOWN)

  return { passedOver, failing: failing.map((p) => p.url), due }
}
