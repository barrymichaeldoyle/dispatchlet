/**
 * The Northside Cycles example, a made-up local bike shop, shared by the landing board, the demo
 * player, its poster and the step sections. It is always labelled as an example.
 */

/**
 * The run's timeline in milliseconds. The written answers and the posts are typed; everything
 * else arrives as whole lines. Research holds on the repeat it finds, because that is the point
 * of the product.
 */
export const TIMING = {
  /**
   * One question at a time, slow enough to read: each answer goes in, holds for a moment, then
   * lands in the summary just before the next question. Kept brisk so the posts arrive about
   * half a minute in; the question about repeats and slow news days holds longest.
   */
  QUESTION_STARTS: [300, 2900, 4600, 6700, 9300, 11200, 13300],
  ANSWERED: [2700, 4400, 6500, 9100, 11000, 13100, 14700],
  TYPE_START: 700,
  TYPE_DURATION: 1500,
  CHANNEL_TICKS: [3500, 3800],
  AVOID_START: 5100,
  AVOID_DURATION: 900,
  SOURCE_START: 7200,
  SOURCE_INTERVAL: 350,
  DAILY: 9900,
  RUN_TIME: 10400,
  STORY_COUNT: 12300,
  POSTING: 14100,
  /** Every question is answered; the cursor goes to the button. */
  DONE: 14900,
  CURSOR_START: 15700,
  CURSOR_TRAVEL: 500,
  CLICK: 16200,
  /** The workspace opens out from the answers once they are submitted. */
  EXPAND: 16800,
  PLAYBOOK: 17300,
  RULE_START: 17600,
  RULE_INTERVAL: 750,
  READY: 20300,
  /** "Playbook created" only once the playbook is actually ready. */
  CREATED: 20300,
  RESEARCH: 20800,
  EVENT_STARTS: [21100, 22600, 24100],
  CANDIDATE_START: 25600,
  CANDIDATE_INTERVAL: 400,
  RESOLVE_START: 27300,
  RESOLVE_INTERVAL: 550,
  MATCH: 29000,
  MATCH_HOLD: 1600,
  POSTS: 32700,
  X_START: 32950,
  X_DURATION: 1750,
  LI_START: 34950,
  LI_DURATION: 2250,
  POSTS_READY: 37600,
  STORY_2: 38600,
  STORY_3: 39450,
  WRITING_SETTLED: 39800,
  BUFFER: 40800,
  SLOT_START: 41200,
  SLOT_INTERVAL: 900,
  RECEIPT: 43800,
  /** The next morning: it runs again without anyone touching it, and skips what it posted. */
  NEXT_DAY: 45900,
  NEXT_ROW_START: 47100,
  NEXT_ROW_INTERVAL: 800,
  NEXT_RECEIPT: 50500,
  NEXT_CLOSING: 51900,
  /** The run ends once the closing line has settled; the last frame holds. */
  DURATION: 55000,
} as const

/** When each research candidate settles: the three new stories first, then the repeat after its match, then the PR piece. */
export function resolveAt(index: number): number {
  const { RESOLVE_START, RESOLVE_INTERVAL, MATCH, MATCH_HOLD } = TIMING
  if (index < 3) return RESOLVE_START + index * RESOLVE_INTERVAL
  if (index === 3) return MATCH + MATCH_HOLD
  return MATCH + MATCH_HOLD + RESOLVE_INTERVAL
}

/** The made-up account every example on the landing page belongs to. */
export const ACCOUNT = {
  name: 'Northside Cycles',
  handle: '@northsidecycles',
  initials: 'NC',
  blurb: 'A local bike shop on X and LinkedIn, from setup to its second day.',
} as const

/** The setup questions, answered for Northside Cycles. */
export const ANSWERS = {
  topic: 'Cycling news for riders around the city: routes, races and bike lanes',
  channels: ['X', 'LinkedIn'],
  /** Every text channel Dispatchlet supports, offered in the setup; this account picks two. */
  allChannels: ['X', 'LinkedIn', 'Threads', 'Bluesky', 'Mastodon'],
  avoid: 'Brand sales and press releases',
  sources: ['road.cc', 'cyclingweekly.com', 'bbc.co.uk', 'theguardian.com'],
  time: '08:00',
  stories: 3,
} as const

/** The answers as they build up beside the questions, one row per question. */
export const ANSWER_ROWS = [
  ['Research', ANSWERS.topic],
  ['Channels', 'X and LinkedIn'],
  ['Avoid', ANSWERS.avoid],
  ['Sources', '4 sites, others allowed'],
  ['Runs', `Daily at ${ANSWERS.time}`],
  ['Stories', `Up to ${ANSWERS.stories} a day`],
  ['Posting', 'Scheduled in Buffer'],
]

export const RULES = [
  ['Sources', 'Your 4 sites, plus other reliable outlets.'],
  ['Voice', 'Friendly and local, no hype.'],
  ['Rules', 'Verify the source. Skip brand sales, press releases and repeats.'],
  ['Delivery', 'From 09:00, 3 hours apart.'],
]
export const STORIES = [
  {
    title: 'A coastal gravel route opens',
    source: 'road.cc',
    time: '09:00',
    posts: [
      [
        'X',
        'A new 40 km gravel route along the coast opens this weekend, mostly traffic-free. Our pick for a Sunday ride. road.cc/…',
      ],
      [
        'LinkedIn',
        'A new 40 km coastal gravel route opens this weekend. More traffic-free riding close to home is good news for every rider, new or experienced. road.cc/…',
      ],
    ],
  },
  {
    title: 'The city adds 12 km of bike lanes',
    source: 'BBC',
    time: '12:00',
    posts: [
      [
        'X',
        'The city is adding 12 km of protected bike lanes this year, including two routes into the centre. bbc.co.uk/news/…',
      ],
      [
        'LinkedIn',
        'The city will build 12 km of protected bike lanes this year. Safer routes into the centre make cycling a real option for more commuters. bbc.co.uk/news/…',
      ],
    ],
  },
  {
    title: 'A tour stage comes through town',
    source: 'Cycling Weekly',
    time: '15:00',
    posts: [
      [
        'X',
        'Stage 4 of the national tour comes through town on Thursday. Best spot to watch: the climb out of the high street. cyclingweekly.com/…',
      ],
      [
        'LinkedIn',
        'The national tour’s fourth stage passes through town on Thursday, with roads closed from midday. A good day to leave the car at home. cyclingweekly.com/…',
      ],
    ],
  },
]
export const CANDIDATES = [
  ...STORIES.map(({ title, source }) => [title, 'New, selected', source]),
  ['The bike lane plan is approved', 'Already posted, skipped', 'The Guardian'],
  ['A chain store’s spring sale', 'Brand sale, skipped', 'Press release'],
]

/**
 * The second run, the next morning. Two stories are new; two are yesterday's stories reported by
 * other outlets, so they are skipped. With only two worth posting, it schedules fewer.
 */
export const NEXT_DAY = [
  ['A bike library opens at the station', 'New, goes out at 09:00', 'BBC'],
  ['Summer night rides return', 'New, goes out at 12:00', 'road.cc'],
  ['A coastal gravel route opens', 'Already posted, skipped', 'Cycling Weekly'],
  ['The city adds 12 km of bike lanes', 'Already posted, skipped', 'The Guardian'],
]

export const PREVIOUS_POST =
  'The council has approved its plan for protected bike lanes across the city. We’ll share the routes as soon as they’re out.'
