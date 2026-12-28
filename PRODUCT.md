# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary (confirmed 2026-12-11): small businesses and creators who already use Buffer and want their social feeds kept fresh without doing the research themselves. They know what their account is about, but don't have the time to find a new story every day, check they haven't already shared it and write a post for each channel.

Secondary: people who work from Claude or their own scripts and want to drive Dispatchlet from there through the MCP server, API, webhooks and run URLs. Also the original audience, accounts that share news about one topic (a local food page, an F1 fan account, a software changelog). Those remain good examples but are no longer the main voice.

## Product Purpose

Dispatchlet is a research agent for Buffer. You describe what you post about once, by answering seven questions that become an editable playbook. Daily or weekly, it finds new stories from your sources and the web, skips anything you've already posted or scheduled, writes a post for each channel in your voice, and puts them in Buffer as drafts to approve or straight into the queue.

Success: a visitor connects Buffer, sees a dry run that looks like something they'd post, and lets it run on its own.

## Positioning

- Unlike tools that turn a feed into Buffer posts, it judges each story and skips repeats and weak ones. On a slow day it posts less.
- Unlike AI writing tools, it finds the story itself and checks your history in Buffer before writing.
- It's built only on Buffer's public API. You sign in with Buffer, and posts go to your own queue or drafts.
- It won a Buffer Commit Award. Buffer chose it as one of 16 winners of its first contest for apps built on its API (announced 7 December 2026).

## Operating Context

- Lives alongside Buffer. The app is a sidebar of automations and channels, like Buffer's own.
- Every run is logged live: what it searched, what it found, what it skipped and why, and what it cost. Any run can be shared by link.
- Drafts are approved in the app, from the digest email, or through the API and MCP.
- Can be driven from claude.ai, Claude Code, Cursor and other MCP clients, as well as the REST API, webhooks and inbound run hooks (for example a GitHub release).

## Capabilities and Constraints

- Channels: X, LinkedIn, Threads, Bluesky, Mastodon and Facebook Pages. Instagram business accounts get headline cards (added 2026-12-11). TikTok is not supported.
- Research modes: recent news, history, and "on this day".
- Schedules: daily, or weekly on chosen days. Posts go out as drafts, in the queue, spread through the day, or one story per posting day.
- Learns from how past posts performed. Skip reasons can become playbook rules. Good stories it didn't post can go to Buffer Ideas.
- Pricing (confirmed 2026-12-11, show both on the site):
  - The first 10 runs are free, with no card needed. A free run that produces no posts is not counted, up to 10 per account (added 2026-12-28).
  - Paid plan through Paddle: $12 a month or $120 a year. It includes 60 runs and 10 dry runs a month by default (`PLAN_RUNS_PER_MONTH`, `PLAN_DRY_RUNS_PER_MONTH`); confirm the production values before quoting them.
  - Or bring your own Anthropic key, about $0.07 a run.
  - Invites (live 2026-12-11): give a month, get a month. A friend's first month is free; the referrer earns a month once the friend pays for one (two for a yearly friend), up to 12 a year.
  - Feedback that ships earns thanks runs, given by hand. The app promises it, so give them when marking something done.
- Posts are labelled AI-assisted in Buffer. Buffer tokens are encrypted and deleted when you disconnect.
- Stack: TanStack Start on Cloudflare Workers, Convex, Tailwind plus a large `src/styles.css`. Every push to `main` deploys to production.

## Brand Commitments

- Name: Dispatchlet. Wordmark and mark in `public/wordmark.svg`, `public/mark.svg` and `src/components/wordmark.tsx`.
- Must say it is not a Buffer product. Buffer's name is set in its own brand style (`BrandText`).
- Voice, as seen in existing copy: plain, specific and factual, with British spelling and no hype. The origin story is told in Barry's first person.
- Never invent claims in Barry's voice, such as build time, "built in public" or how often something runs.

## Evidence on Hand

- Buffer Commit Award: https://buffer.com/resources/buffer-commit-winners-2026/
- GrandPrixPicks, Barry's F1 predictions game, posts through Dispatchlet, but not daily. A real post: the Maria Teresa de Filippis centenary, 11 November 2026 (in `src/routes/index.tsx`).
- The source is public under the Elastic License 2.0, with a `pre-window` tag showing what existed before the contest.
- Cost write-up: /blog/cost-per-run.
- Absences: no customer testimonials, logos or usage numbers. Most production accounts are Buffer staff. "Good News Today" is a made-up demo account and must stay labelled as an example. Don't fabricate any of these.

## Product Principles

1. Show the real work: researched, skipped and why. Trust comes from seeing the agent's reasoning, not from claims.
2. Drafts first. Nothing reaches an audience until the user trusts it.
3. Fewer, better posts. A quiet day means fewer posts, never filler.
4. It fits inside Buffer and doesn't replace it.
5. Only claim what can be checked.
