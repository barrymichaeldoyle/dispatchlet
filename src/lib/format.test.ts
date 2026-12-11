import { describe, expect, it } from 'vitest'
import {
  webHref,
  errorText,
  bufferChannelUrl,
  channelHint,
  whenInSentence,
  channelProblem,
  ideaLinkState,
  draftEmailNote,
  metricLabel,
  relativeWhen,
  runOutcome,
  listInWords,
  reconnectGains,
  serviceList,
  zoneName,
} from './format'

const none = { usable: 0, blocked: 0, others: [] as string[], syncing: false, syncError: null }

describe('the channel step in setup', () => {
  it('names the networks Dispatchlet cannot post to', () => {
    expect(serviceList(['instagram'])).toBe('Instagram')
    expect(serviceList(['facebookGroup', 'instagram', 'tiktok'])).toBe(
      'Facebook Groups, Instagram or TikTok',
    )
    expect(channelHint({ ...none, others: ['instagram'] })).toBe(
      'Dispatchlet can’t post to Instagram yet. Connect X, LinkedIn, Threads, Bluesky, Mastodon or a Facebook Page in Buffer, then sync again.',
    )
    expect(channelHint({ ...none, usable: 2, others: ['instagram'] })).toBe(
      'Text channels in your Buffer account. Pick as many as you like. Dispatchlet can’t post to Instagram yet.',
    )
  })

  it('says when Buffer has the channels but will not let them be used', () => {
    expect(channelHint({ ...none, blocked: 1 })).toMatch(/won’t let Dispatchlet use these/)
    expect(channelProblem('locked')).toMatch(/plan’s channel limit/)
    expect(channelProblem('disconnected')).toMatch(/Reconnect it there/)
  })

  it('prefers the sync state and errors over the empty message', () => {
    expect(channelHint({ ...none, syncing: true })).toBe('Reading your channels from Buffer.')
    expect(channelHint({ ...none, syncError: 'Buffer did not answer.' })).toBe(
      'Buffer did not answer.',
    )
    expect(channelHint(none)).toBe(
      'Connect X, LinkedIn, Threads, Bluesky, Mastodon or a Facebook Page in Buffer, then sync again.',
    )
  })
})

describe('the Buffer Ideas link on a story', () => {
  it('stays hidden until Ideas is switched on, then asks for a reconnect or offers the link', () => {
    expect(ideaLinkState(false, 'off')).toBe('hidden')
    expect(ideaLinkState(false, 'reconnect')).toBe('reconnect')
    expect(ideaLinkState(false, 'ready')).toBe('save')
    expect(ideaLinkState(true, 'off')).toBe('saved')
  })
})

describe('channels Dispatchlet cannot post to', () => {
  it('are named, not hidden', () => {
    expect(channelProblem('unsupported', 'instagram')).toBe(
      'Dispatchlet can’t post to Instagram yet.',
    )
    expect(channelProblem('unsupported', 'tiktok')).toBe('Dispatchlet can’t post to TikTok yet.')
  })
})

describe('a post metric in words', () => {
  it('spells out Buffer’s camelCase and snake_case names, and marks a percentage', () => {
    expect(metricLabel({ type: 'impressions', value: 1200, unit: 'count' })).toBe(
      '1,200 impressions',
    )
    expect(metricLabel({ type: 'engagementRate', value: 3.5, unit: 'percentage' })).toBe(
      '3.5% engagement rate',
    )
    expect(metricLabel({ type: 'totalTimeWatched', value: 90, unit: 'count' })).toBe(
      '90 total time watched',
    )
    expect(metricLabel({ type: 'link_clicks', value: 2, unit: 'count' })).toBe('2 link clicks')
  })
})

describe('links into Buffer', () => {
  it('open the post itself when Buffer gave an id, unless it was deleted there', () => {
    expect(bufferChannelUrl('c1', 'draft', 'abc123')).toBe(
      'https://publish.buffer.com/posts/abc123',
    )
    expect(bufferChannelUrl('c1', 'queued', 'abc123')).toBe(
      'https://publish.buffer.com/posts/abc123',
    )
    expect(bufferChannelUrl('c1', 'deleted', 'abc123')).toBe(
      'https://publish.buffer.com/channel/c1/tab/queue',
    )
  })

  it('open drafts on the drafts tab and other posts on their channel', () => {
    expect(bufferChannelUrl('c1', 'draft')).toBe('https://publish.buffer.com/schedule?tab=drafts')
    expect(bufferChannelUrl('c1', 'queued')).toBe('https://publish.buffer.com/channel/c1/tab/queue')
    expect(bufferChannelUrl('c1', 'sent')).toBe('https://publish.buffer.com/channel/c1/tab/sent')
  })
})

describe('a time zone in words', () => {
  it('names the city, not the region', () => {
    expect(zoneName('Africa/Johannesburg')).toBe('Johannesburg time')
    expect(zoneName('America/New_York')).toBe('New York time')
    expect(zoneName('America/Argentina/Buenos_Aires')).toBe('Buenos Aires time')
  })

  it('leaves UTC as it is', () => {
    expect(zoneName('UTC')).toBe('UTC')
  })
})

describe('times on the home page', () => {
  const zone = 'Africa/Johannesburg'
  // 11 Nov 2026, 20:50 in Johannesburg (UTC+2).
  const now = Date.UTC(2026, 10, 11, 18, 50)
  it('names today, tomorrow and yesterday in the person’s zone', () => {
    expect(relativeWhen(Date.UTC(2026, 10, 11, 7, 0), zone, now)).toBe('Today, 09:00')
    expect(relativeWhen(Date.UTC(2026, 10, 12, 7, 0), zone, now)).toBe('Tomorrow, 09:00')
    expect(relativeWhen(Date.UTC(2026, 10, 10, 7, 0), zone, now)).toBe('Yesterday, 09:00')
    // 22:30 UTC on the 11th is already the 12th in Johannesburg.
    expect(relativeWhen(Date.UTC(2026, 10, 11, 22, 30), zone, now)).toBe('Tomorrow, 00:30')
  })
  it('uses the weekday within a week, then the date', () => {
    expect(relativeWhen(Date.UTC(2026, 10, 14, 7, 0), zone, now)).toBe('Sat, 09:00')
    expect(relativeWhen(Date.UTC(2026, 10, 20, 7, 0), zone, now)).toBe('20 Nov, 09:00')
  })
})

describe('what drafts promise about email', () => {
  it('promises an approve link only when one will be sent', () => {
    expect(draftEmailNote('every', true)).toMatch(/emails you an approve link/)
    expect(draftEmailNote('drafts', true)).toMatch(/emails you an approve link/)
    expect(draftEmailNote('problems', true)).toMatch(/Approval emails are off .*only problems/)
    expect(draftEmailNote('never', true)).toMatch(/Approval emails are off .*never/)
    expect(draftEmailNote('every', false)).toMatch(/^Email is off in Settings/)
  })
})

describe('whenInSentence', () => {
  const now = Date.UTC(2026, 10, 12, 18, 0) // Thursday
  it('says today, tomorrow, a weekday within the week, then a date', () => {
    expect(whenInSentence(Date.UTC(2026, 10, 12, 21, 0), 'UTC', now)).toBe('today at 21:00')
    expect(whenInSentence(Date.UTC(2026, 10, 13, 9, 0), 'UTC', now)).toBe('tomorrow at 09:00')
    expect(whenInSentence(Date.UTC(2026, 10, 16, 9, 0), 'UTC', now)).toBe('on Monday at 09:00')
    expect(whenInSentence(Date.UTC(2026, 10, 20, 9, 0), 'UTC', now)).toBe('on 20 Nov at 09:00')
  })

  it('counts days in the automation’s zone', () => {
    // 23:30 UTC on the 12th is already the 13th in Johannesburg.
    expect(whenInSentence(Date.UTC(2026, 10, 12, 23, 30), 'Africa/Johannesburg', now)).toBe(
      'tomorrow at 01:30',
    )
  })
})

describe('an error in words', () => {
  it('keeps the app’s own message and drops Convex’s wrapping', () => {
    expect(
      errorText(
        new Error('[CONVEX M(runs:trigger)] Uncaught Error: No free runs left.\n    at x (y.js:1)'),
        'f',
      ),
    ).toBe('No free runs left.')
  })
  it('shows the fallback for a redacted production error', () => {
    expect(
      errorText(
        new Error('[CONVEX M(runs:trigger)] [Request ID: 3f2a] Server Error'),
        'Not started.',
      ),
    ).toBe('Not started.')
    expect(errorText('nope', 'Not started.')).toBe('Not started.')
  })
  it('reads a ConvexError’s sentence from its data', () => {
    const error = Object.assign(
      new Error('[CONVEX M(runs:trigger)] [Request ID: 1] Server Error'),
      {
        data: 'No free runs left.',
      },
    )
    expect(errorText(error, 'Not started.')).toBe('No free runs left.')
  })
})

describe('a link from outside data', () => {
  it('keeps only http and https', () => {
    expect(webHref('https://a.com/x')).toBe('https://a.com/x')
    expect(webHref('http://a.com')).toBe('http://a.com')
    expect(webHref('javascript:alert(1)')).toBeUndefined()
    expect(webHref('data:text/html,hi')).toBeUndefined()
    expect(webHref(null)).toBeUndefined()
  })
})

describe('a finished run in one sentence', () => {
  const noPosts = { sent: 0, booked: 0, drafts: 0, held: 0, deleted: 0, dry: 0 }
  it('says where the posts are now, drafts first', () => {
    expect(runOutcome('scheduled', 2, 4, { ...noPosts, drafts: 1, sent: 1 })).toBe(
      '1 draft is waiting for your approval.',
    )
    expect(runOutcome('now', 2, 4, { ...noPosts, booked: 1, sent: 1 })).toBe(
      '1 post scheduled in Buffer, 1 post already sent.',
    )
  })
  it('says posts deleted in Buffer did reach it', () => {
    expect(runOutcome('now', 3, 5, { ...noPosts, deleted: 3 })).toBe(
      '3 posts reached Buffer, then were deleted there.',
    )
  })
  it('tells a quiet run from an empty one, and a dry run by what it would send', () => {
    expect(runOutcome('scheduled', 0, 4, noPosts)).toBe('Nothing new worth posting this time.')
    expect(runOutcome('scheduled', 0, 0, noPosts)).toBe('No stories found this time.')
    expect(runOutcome('dry', 2, 4, { ...noPosts, dry: 2 })).toBe(
      'It would send 2 posts for 2 stories.',
    )
  })
})

describe('what reconnecting Buffer would unlock', () => {
  const base = { ideas: 'off' as const, insights: 'off' as const, channels: [] }

  it('is nothing when the grant already covers everything', () => {
    expect(reconnectGains(base)).toEqual([])
    expect(
      reconnectGains({ ...base, channels: [{ service: 'instagram', problem: 'unsupported' }] }),
    ).toEqual([])
  })

  it('names each network once, then the other features', () => {
    expect(
      reconnectGains({
        ...base,
        ideas: 'reconnect',
        channels: [
          { service: 'instagram', problem: 'reconnect' },
          { service: 'instagram', problem: 'reconnect' },
          { service: 'x', problem: null },
        ],
      }),
    ).toEqual(['post headline cards to Instagram', 'save stories to Buffer Ideas'])
  })

  it('lists them in words', () => {
    expect(listInWords(['a'])).toBe('a')
    expect(listInWords(['a', 'b'])).toBe('a and b')
    expect(listInWords(['a', 'b', 'c'])).toBe('a, b and c')
  })
})
