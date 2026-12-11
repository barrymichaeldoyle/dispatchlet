import { expect, test, type Page } from '@playwright/test'
import { TIMING as T, resolveAt } from '../src/lib/example-run'

/**
 * Freezes the fake clock so only the test moves time. A busy machine can spend more than the
 * margin between reading the time and pausing, so it retries further ahead.
 */
async function pauseClock(page: Page) {
  for (const ahead of [100, 1000, 10_000]) {
    try {
      await page.clock.pauseAt(await page.evaluate((ms) => Date.now() + ms, ahead))
      return
    } catch (error) {
      if (ahead === 10_000 || !String(error).includes('Cannot fast-forward to the past'))
        throw error
    }
  }
}

/** Freezes the clock and rewinds the open demo to its start, so any skipped time is harmless. */
async function pausePlayback(page: Page) {
  await pauseClock(page)
  await page.getByRole('dialog').getByRole('slider', { name: 'Walkthrough progress' }).press('Home')
}

test('full-screen walkthrough plays from brief to scheduled posts, pauses, and replays', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await page.goto('/')
  await expect(page.locator('#start')).toHaveAttribute('data-enhanced', 'true')
  await expect(page.getByRole('heading', { name: 'See how it works.' })).toBeVisible()
  await page.locator('.flow-launch-icon').scrollIntoViewIfNeeded()
  const icon = (await page.locator('.flow-launch-icon').boundingBox())!
  await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2)
  const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
  await expect(demo).toBeVisible()
  await pausePlayback(page)
  // Playback time only advances while playing, so track it separately from the clock.
  let played = 0
  const playTo = async (time: number) => {
    await page.clock.runFor(time - played)
    played = time
  }
  await playTo(T.TYPE_START + 1000)
  const brief = demo.getByLabel('Example question').locator('.flow-stream').first()
  await expect(brief).toContainText('Cycling news')
  await expect(brief).not.toContainText('and communities')
  await demo.getByRole('button', { name: 'Pause walkthrough', exact: true }).click()
  const pausedBrief = await brief.textContent()
  await page.clock.runFor(3000)
  await expect(brief).toHaveText(pausedBrief ?? '')
  await demo.getByRole('button', { name: 'Resume walkthrough', exact: true }).click()
  await playTo(T.PLAYBOOK + 600)
  await expect(demo.getByRole('heading', { name: 'It writes a playbook.' })).toBeVisible()
  await playTo(T.EVENT_STARTS[1] + 600)
  await expect(demo.getByText('Searching trusted sources')).toBeVisible()
  await expect(
    demo.locator('.flow-event p').filter({ hasText: '4 pages read, original reporting verified.' }),
  ).toBeVisible()
  await playTo(T.POSTS_READY + 300)
  await expect(demo.locator('.flow-post[data-selected="true"]')).toHaveCount(1)
  await expect(
    demo.locator('.flow-post[data-selected="true"]').getByText('2 posts ready', { exact: true }),
  ).toBeVisible()
  await playTo(T.SLOT_START + 2 * T.SLOT_INTERVAL + 300)
  await expect(demo.locator('.flow-schedule li[data-revealed="true"]')).toHaveCount(3)
  await playTo(T.DURATION - 1000)
  await expect(demo.locator('.flow-schedule')).toBeVisible()
  await expect(demo.locator('.flow-player')).not.toContainText('Walkthrough complete')
  await playTo(T.DURATION + 100)
  await expect(demo.locator('.flow-player')).toContainText('Walkthrough complete')
  await expect(demo.locator('.flow-receipt')).toContainText('Scheduled 6 posts.')
  await demo.getByRole('button', { name: 'Replay walkthrough' }).click()
  await expect(demo.getByRole('heading', { name: 'Answer a few quick questions.' })).toBeVisible()
  await expect(demo.locator('.flow-receipt')).not.toBeVisible()
})

test('closing pauses playback, restores focus and page position, and allows resuming', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto('/')
  const opener = page.locator('.flow-launch-action')
  await expect(opener).toBeEnabled()
  await opener.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  await opener.click()
  const demo = page.getByRole('dialog')
  await page.clock.runFor(2000)
  await demo.getByRole('button', { name: 'Close walkthrough' }).click()
  await expect(demo).not.toBeVisible()
  const progress = await page.locator('.flow-progress').getAttribute('aria-valuenow')
  await expect(opener).toBeFocused()
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
  await page.clock.runFor(3000)
  await expect(page.locator('.flow-progress')).toHaveAttribute('aria-valuenow', progress ?? '')
  await page.getByRole('button', { name: 'Resume demo', exact: true }).click()
  await expect(demo).toBeVisible()
  await page.clock.runFor(1000)
  expect(
    Number(
      await demo
        .getByRole('slider', { name: 'Walkthrough progress' })
        .getAttribute('aria-valuenow'),
    ),
  ).toBeGreaterThan(Number(progress))
  await page.keyboard.press('Escape')
  await expect(demo).not.toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume demo', exact: true })).toBeFocused()
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden')
})

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1360, height: 900 },
  { width: 844, height: 390 },
]) {
  test(`focused player fills ${viewport.width}×${viewport.height} with persistent controls`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog')
    await expect(demo).toBeVisible()
    const assertViewport = async () => {
      const bounds = await demo.boundingBox()
      expect(bounds?.x).toBe(0)
      expect(bounds?.y).toBe(0)
      expect(bounds?.width).toBe(viewport.width)
      expect(bounds?.height).toBe(viewport.height)
      for (const name of ['Close walkthrough', 'Read instead']) {
        const button = await demo.getByRole('button', { name, exact: true }).boundingBox()
        expect(button!.y).toBeGreaterThanOrEqual(0)
        expect(button!.y + button!.height).toBeLessThanOrEqual(viewport.height)
      }
      for (const control of await demo.locator('.flow-transport').all()) {
        const transport = await control.boundingBox()
        expect(transport!.x).toBeGreaterThanOrEqual(0)
        expect(transport!.x + transport!.width).toBeLessThanOrEqual(viewport.width)
        expect(transport!.y + transport!.height).toBeLessThanOrEqual(viewport.height)
      }
      expect(
        await demo.evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
        ),
      ).toBe(true)
    }
    await assertViewport()
    await expect(demo).toHaveCSS('animation-name', 'none')
    for (const chapter of ['Your answers', 'The playbook', 'Research', 'Your posts', 'In Buffer']) {
      await demo.getByRole('button', { name: chapter, exact: true }).click()
      await assertViewport()
    }
    await page.keyboard.press('Escape')
    await expect(demo).not.toBeVisible()
  })
}

test('focus stays inside the player and Read instead moves to the step-by-step run', async ({
  page,
  browserName,
}) => {
  // Safari only tabs to text fields and links unless the user turns on full keyboard access.
  test.skip(browserName === 'webkit', 'Safari does not tab to buttons by default')
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await expect(demo.getByRole('button', { name: 'Close walkthrough' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(demo.getByRole('radio', { name: 'System' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(demo.getByRole('button', { name: 'Read instead' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(demo.getByRole('radio', { name: 'System' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(demo.getByRole('button', { name: 'Close walkthrough' })).toBeFocused()
  const backgroundScroll = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, 600)
  expect(await page.evaluate(() => window.scrollY)).toBe(backgroundScroll)
  await demo.getByRole('button', { name: 'Read instead' }).click()
  await expect(demo).not.toBeVisible()
  await expect(page.getByRole('heading', { name: 'One run, step by step.' })).toBeFocused()
  await expect(
    page.getByRole('heading', { name: 'It writes a playbook you can edit.' }),
  ).toBeVisible()
})

test('player adapts to orientation changes without changing the landing page scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await expect(demo).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(async () => (await demo.boundingBox())?.height).toBe(390)
  await expect(demo.getByRole('button', { name: 'Close walkthrough' })).toBeInViewport()
  await expect(demo.getByRole('button', { name: 'Pause walkthrough' })).toBeInViewport()
  await expect(demo.getByRole('button', { name: 'Read instead' })).toBeInViewport()
})

for (const viewport of [
  { width: 1360, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
]) {
  test(`streaming content stays anchored at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog')
    await expect(demo).toBeVisible()
    await pausePlayback(page)
    const scene = demo.locator('.flow-scene')
    const origin = (await scene.boundingBox())!.y
    const recorded = new Map<string, { y: number; height: number }>()
    let previous = 0
    for (const time of [
      ...Array.from({ length: Math.floor(T.DURATION / 1000) - 1 }, (_, i) => (i + 1) * 1000),
      T.DURATION,
    ]) {
      // Opening out from the answers is the one deliberate layout change; measure from there.
      if (previous < T.EXPAND && time >= T.EXPAND) recorded.clear()
      // On phones the answered questions fold away so the answers and button fit; also deliberate.
      if (previous < T.DONE && time >= T.DONE) recorded.clear()
      await page.clock.fastForward(time - previous)
      previous = time
      await expect(demo.getByRole('slider', { name: 'Walkthrough progress' })).toHaveAttribute(
        'aria-valuenow',
        String((time / 1000) | 0),
      )
      // On small screens the workspace scrolls to follow the question being answered, so the
      // first chapter is exempt here and items are measured from the top of the scene.
      if (time >= T.PLAYBOOK || viewport.width >= 1100)
        expect(
          Math.abs((await scene.boundingBox())!.y - origin),
          `chapter origin at ${time}ms`,
        ).toBeLessThan(1)
      const items = await demo
        .locator(
          '.setup-answers, .setup-summary, .flow-document-title, .flow-post[data-selected="true"], .flow-reveal[data-revealed="true"]:not(.flow-next-day)',
        )
        .evaluateAll((elements) =>
          elements
            .filter(
              (element) =>
                element.getClientRects().length > 0 &&
                getComputedStyle(element).visibility !== 'hidden',
            )
            .map((element) => {
              const rect = element.getBoundingClientRect()
              const key = element.matches('.setup-answers, .setup-summary')
                ? 'brief'
                : element.classList.contains('flow-document-title')
                  ? 'document'
                  : element.matches('.flow-candidates li')
                    ? element.children[1]?.textContent
                    : element.matches('.setup-answers dd')
                      ? element.previousElementSibling?.textContent
                      : (element
                          .querySelector('.flow-channel [role="img"]')
                          ?.getAttribute('aria-label') ??
                        element.querySelector('strong')?.textContent ??
                        element.querySelector(':scope > span')?.textContent ??
                        element.className)
              return {
                key: `${element.closest('.flow-panel')?.getAttribute('aria-label')}:${element.className}:${key}`,
                y: rect.y - (element.closest('.flow-scene')?.getBoundingClientRect().y ?? 0),
                height: rect.height,
              }
            }),
        )
      const chapter = await demo.locator('.flow-stages [aria-current="step"]').textContent()
      for (const item of items) {
        const stableKey = `${chapter}:${item.key}`
        const before = recorded.get(stableKey)
        if (before) {
          expect(Math.abs(item.y - before.y), `${item.key} moved at ${time}ms`).toBeLessThan(1)
          expect(
            Math.abs(item.height - before.height),
            `${item.key} resized at ${time}ms`,
          ).toBeLessThan(1)
        } else recorded.set(stableKey, item)
      }
    }
  })
}

for (const viewport of [
  { width: 1470, height: 828 },
  { width: 390, height: 844 },
]) {
  test(`typed words stay on the line they start on at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog')
    await expect(demo).toBeVisible()
    await pausePlayback(page)
    // Where each typed character sits inside its own text block, for every block on screen.
    const positions = () =>
      demo.locator('.flow-text').evaluateAll((blocks) =>
        blocks
          .filter((block) => block.getClientRects().length > 0)
          .map((block) => {
            const origin = block.getBoundingClientRect()
            const typed = block.querySelector('.flow-stream')?.firstChild
            const range = document.createRange()
            return Array.from({ length: typed?.textContent?.length ?? 0 }, (_, index) => {
              range.setStart(typed!, index)
              range.setEnd(typed!, index + 1)
              const rect = range.getBoundingClientRect()
              return [Math.round(rect.x - origin.x), Math.round(rect.y - origin.y)]
            })
          }),
      )
    let previous = 0
    let wrapped = false
    for (const [from, to] of [
      [T.TYPE_START, T.TYPE_START + T.TYPE_DURATION],
      [T.X_START, T.LI_START + T.LI_DURATION],
    ]) {
      let before: number[][][] = []
      for (let time = from; time <= to + 100; time += 100) {
        await page.clock.fastForward(time - previous)
        previous = time
        const now = await positions()
        for (const [block, characters] of now.entries()) {
          const earlier = before[block] ?? []
          expect(
            characters.slice(0, earlier.length),
            `text block ${block} reflowed at ${time}ms`,
          ).toEqual(earlier.slice(0, characters.length))
          wrapped ||= characters.some(([, y]) => y !== characters[0][1])
        }
        before = now
      }
    }
    // The check only means something if some of the text ran over more than one line.
    expect(wrapped).toBe(true)
  })
}

test('research skips previous coverage and spreads three fresh stories across both channels', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  const candidates = demo.locator('.flow-candidates')
  const garden = candidates.locator('li').filter({ hasText: 'The bike lane plan is approved' })
  // The repeat pauses on its match before it is skipped.
  await page.clock.runFor(T.MATCH + 300)
  await expect(garden).toHaveAttribute('data-state', 'matching')
  await expect(garden.locator('[data-active="true"]')).toHaveText('Matches an earlier post')
  await expect(candidates).toContainText('You’ve already posted the bike lane plan')
  await page.clock.runFor(resolveAt(4) + 300 - (T.MATCH + 300))
  await expect(candidates.locator('li')).toHaveCount(5)
  await expect(candidates.locator('.is-selected')).toHaveCount(3)
  await expect(garden.locator('[data-active="true"]')).toHaveText('Already posted, skipped')
  await page.clock.runFor(T.WRITING_SETTLED + 500 - (resolveAt(4) + 300))
  await expect(demo.locator('.flow-post[data-selected="true"]')).toHaveCount(1)
  await expect(demo.locator('.flow-post[data-selected="true"]')).toContainText(
    'A coastal gravel route opens',
  )
  const selectedPost = demo.locator('.flow-post[data-selected="true"]')
  await expect(selectedPost.locator('.flow-channel [role="img"]')).toHaveCount(2)
  expect(
    await selectedPost
      .locator('.flow-channel [role="img"]')
      .evaluateAll((marks) => marks.map((mark) => mark.getAttribute('aria-label'))),
  ).toEqual(['X', 'LinkedIn'])
  await expect(selectedPost.locator('.flow-count')).toHaveText(/^\d+ of 280$/)
  await expect(demo.locator('.flow-story-results li[data-revealed="true"]')).toHaveCount(2)
  const example = await demo
    .locator('.flow-post[data-selected="true"] .flow-stream')
    .allTextContents()
  await page.clock.runFor(500)
  await expect(demo.locator('.flow-post[data-selected="true"] .flow-stream')).toHaveText(example)
  await demo.getByRole('button', { name: 'In Buffer', exact: true }).click()
  await expect(demo.locator('.flow-schedule time')).toHaveText(['09:00', '12:00', '15:00'])
  await expect(demo.locator('.flow-schedule li')).toHaveCount(3)
  await expect(demo.locator('.flow-schedule')).not.toContainText('bike lane plan')
  await expect(demo.locator('.flow-schedule')).not.toContainText('company')
  await expect(demo.locator('.flow-receipt')).toContainText('Scheduled 6 posts.')
})

test('restart begins a fresh run from playing, paused and partially typed states', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  const restart = demo.getByRole('button', { name: 'Restart walkthrough' })
  const progress = demo.getByRole('slider', { name: 'Walkthrough progress' })
  await page.clock.runFor(T.CANDIDATE_START + 1000)
  await expect(demo.locator('.flow-candidates')).toBeVisible()
  await restart.click()
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(demo.getByRole('heading', { name: 'Answer a few quick questions.' })).toBeVisible()
  // Safari does not focus a button when it is clicked.
  if (browserName !== 'webkit') await expect(restart).toBeFocused()
  await expect(demo.getByRole('button', { name: 'Pause walkthrough' })).toBeVisible()
  await expect(demo.getByLabel('Example question').locator('.flow-stream').first()).toBeEmpty()
  await page.clock.runFor(2000)
  await expect(demo.getByLabel('Example question').locator('.flow-stream').first()).toContainText(
    'Cycling news',
  )
  await restart.press('Enter')
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(demo.getByLabel('Example question').locator('.flow-stream').first()).toBeEmpty()
  await demo.getByRole('button', { name: 'Your posts', exact: true }).click()
  await expect(demo.getByRole('button', { name: 'Resume walkthrough' })).toBeVisible()
  await restart.click()
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(demo.locator('.flow-player')).toContainText('Your answers playing')
  expect(await demo.locator('.flow-workspace').evaluate((el) => el.scrollTop)).toBe(0)
  await page.clock.runFor(T.PLAYBOOK + 600)
  await expect(demo.getByRole('heading', { name: 'It writes a playbook.' })).toBeVisible()
})

// The smallest screen of each overview breakpoint, plus common sizes. Shorter screens get one
// chapter at a time instead.
for (const viewport of [
  { width: 1536, height: 695 },
  { width: 1440, height: 720 },
  { width: 1280, height: 800 },
  { width: 1200, height: 940 },
  { width: 1100, height: 1030 },
  // A 13-inch MacBook Air with the browser's own bars taken off.
  { width: 1470, height: 828 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`desktop builds one persistent workspace at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog')
    await expect(demo.locator('.flow-workspace')).toHaveClass(/is-overview/)
    await pausePlayback(page)
    // The run opens on the answers alone, then opens out once they are submitted.
    await expect(demo.locator('.flow-workspace')).toHaveClass(/is-intro/)
    await expect(demo.locator('.flow-scene > .flow-panel').first()).toBeHidden()
    await page.clock.fastForward(T.EXPAND + 150)
    await expect(demo.locator('.flow-workspace')).not.toHaveClass(/is-intro/)
    const brief = demo.getByLabel('Example answers')
    const original = await brief.elementHandle()
    const bounds = await brief.boundingBox()
    const columns = demo.locator('.flow-context, .flow-scene > .flow-panel')
    const initialColumns = await columns.evaluateAll((elements) =>
      elements.map((el) => {
        const rect = el.getBoundingClientRect()
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
      }),
    )
    expect(initialColumns).toHaveLength(4)
    // Steps that have not started keep their column but stay hidden.
    await expect(demo.locator('.flow-panel[data-pending="true"]')).toHaveCount(4)
    await expect(demo.locator('.flow-scene > .flow-panel').first()).toBeHidden()
    await expect(demo.locator('.flow-post[data-selected="true"]')).toHaveCount(0)
    let previous = T.EXPAND + 150
    for (const time of [
      T.PLAYBOOK + 1000,
      T.RESEARCH + 3000,
      T.POSTS + 2000,
      T.BUFFER + 2000,
      T.DURATION,
    ]) {
      await page.clock.fastForward(time - previous)
      previous = time
      expect(await original!.evaluate((el) => el.isConnected)).toBe(true)
      expect(await brief.boundingBox()).toEqual(bounds)
      expect(
        await columns.evaluateAll((elements) =>
          elements.map((el) => {
            const rect = el.getBoundingClientRect()
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          }),
        ),
      ).toEqual(initialColumns)
    }
    await expect(demo.locator('.flow-panel[data-pending="true"]')).toHaveCount(0)
    for (const selector of [
      '.setup-answers',
      '.flow-playbook',
      '.is-duplicate',
      '.flow-post[data-selected="true"]',
      '.flow-schedule',
    ]) {
      await expect(demo.locator(selector)).toBeVisible()
    }
    // All four columns stay within the viewport and nothing in them needs scrolling.
    for (const column of await columns.all()) {
      const rect = (await column.boundingBox())!
      expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width)
      expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height)
      const overflow = await column.evaluate((el) => el.scrollHeight - el.clientHeight)
      expect(
        overflow,
        `${await column.getAttribute('aria-label')} overflows by ${overflow}px`,
      ).toBeLessThanOrEqual(1)
    }
    await demo.getByRole('button', { name: 'Replay walkthrough' }).click()
    await expect(demo.locator('.flow-panel[data-pending="true"]')).toHaveCount(4)
    await expect(demo.locator('.flow-post[data-selected="true"]')).toHaveCount(0)
    await expect(demo.locator('.flow-workspace')).toHaveClass(/is-intro/)
  })
}

test('resizing preserves progress while switching between overview and focused chapters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  await page.clock.fastForward(T.POSTS + 2000)
  await demo.getByRole('button', { name: 'Pause walkthrough' }).click()
  const progress = await demo
    .getByRole('slider', { name: 'Walkthrough progress' })
    .getAttribute('aria-valuenow')
  await expect(demo.locator('.flow-playbook')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(demo.locator('.flow-workspace')).not.toHaveClass(/is-overview/)
  await expect(
    demo.getByRole('heading', { name: 'It writes a post for each channel.' }),
  ).toBeVisible()
  await expect(demo.locator('.flow-playbook')).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(demo.locator('.flow-workspace')).toHaveClass(/is-overview/)
  await expect(demo.locator('.flow-playbook')).toBeVisible()
  await expect(demo.locator('.flow-candidates')).toBeVisible()
  await expect(demo.locator('.flow-post[data-selected="true"]')).toBeVisible()
  await expect(demo.getByRole('slider', { name: 'Walkthrough progress' })).toHaveAttribute(
    'aria-valuenow',
    progress!,
  )
})

test('feedback confirms completed work without an elapsed-seconds counter', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  await expect(demo.locator('.flow-player')).not.toContainText(/\d+.*sec/)
  // The button never claims the playbook exists before it does.
  await page.clock.fastForward(T.CLICK - 300)
  await expect(demo.locator('.flow-submit-label .is-active')).toHaveText('Create playbook')
  await page.clock.fastForward(600)
  await expect(demo.locator('.flow-submit-label .is-active')).toHaveText('Creating playbook')
  await expect(demo.locator('.flow-handoff .is-active')).toHaveText('Your part’s done.')
  await page.clock.fastForward(T.CREATED + 200 - (T.CLICK + 300))
  await expect(demo.locator('.flow-submit-label .is-active')).toHaveText('Playbook created')
  await page.clock.fastForward(T.RECEIPT - 1000 - (T.CREATED + 200))
  await expect(demo.locator('.flow-finish-status .is-active')).toContainText('Scheduling in Buffer')
  await expect(demo.locator('.flow-receipt')).not.toBeVisible()
  await expect(demo.getByRole('link', { name: 'Continue with Buffer' })).toHaveCount(0)
  await page.clock.fastForward(1200)
  await expect(demo.locator('.flow-finish-status .is-active')).toContainText('6 posts scheduled')
  await expect(demo.locator('.flow-receipt')).toBeVisible()
  await expect(demo.locator('.flow-player')).not.toContainText(/\d+.*sec/)
})

for (const viewport of [
  { width: 320, height: 568 },
  { width: 1440, height: 900 },
]) {
  test(`completed demo offers a start and can replay at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog')
    await page.clock.fastForward(T.DURATION)
    const start = demo.getByRole('link', { name: 'Continue with Buffer' })
    await expect(start).toBeInViewport()
    await expect(start).toHaveAttribute('href', '/app?signin')
    await page.keyboard.press('Escape')
    await expect(demo).not.toBeVisible()
    // Replay starts the clock-driven run again, so hold time still while checking it restarted.
    await pauseClock(page)
    await page.getByRole('button', { name: 'Replay demo', exact: true }).click()
    await expect(demo).toBeVisible()
    await expect(demo.getByRole('slider', { name: 'Walkthrough progress' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
  })
}

test('desktop story inspection pauses, links the workspace and keeps every preview in place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
  await pausePlayback(page)
  await page.clock.fastForward(T.POSTS_READY)
  await demo
    .locator('.flow-candidates')
    .getByRole('button', { name: 'A tour stage comes through town' })
    .click()
  const active = demo.locator('.flow-post[data-selected="true"]')
  await expect(active).toContainText('The national tour’s fourth stage')
  await expect(demo.locator('.flow-player')).toContainText(/paused/i)
  const progress = await demo
    .getByRole('slider', { name: 'Walkthrough progress' })
    .getAttribute('aria-valuenow')
  await page.clock.fastForward(5000)
  await expect(demo.getByRole('slider', { name: 'Walkthrough progress' })).toHaveAttribute(
    'aria-valuenow',
    progress!,
  )
  await demo.getByRole('button', { name: 'In Buffer', exact: true }).click()
  const previews = demo.locator('.flow-post-previews')
  const original = await previews.boundingBox()
  for (const name of [
    'A coastal gravel route opens',
    'The city adds 12 km of bike lanes',
    'A tour stage comes through town',
  ]) {
    await demo.locator('.flow-schedule').getByRole('button', { name, exact: true }).click()
    await expect(active).toHaveAttribute('aria-label', `${name} posts`)
    await expect(demo.locator('.flow-candidates li[data-highlighted="true"]')).toContainText(name)
    await expect(demo.locator('.flow-schedule li[data-highlighted="true"]')).toContainText(name)
    expect(await previews.boundingBox()).toEqual(original)
    // At 720px tall the columns scroll internally; see the persistent workspace test.
    for (const column of await demo.locator('.flow-context, .flow-scene > .flow-panel').all()) {
      expect(await column.evaluate((el) => getComputedStyle(el).overflowY)).toMatch(/auto|scroll/)
    }
  }
  // The last step now stops before the next morning, so the run restarts rather than replays.
  await demo.getByRole('button', { name: 'Restart walkthrough' }).click()
  await expect(demo.locator('.flow-panel[data-pending="true"]')).toHaveCount(4)
  await expect(demo.locator('[data-highlighted="true"]')).toHaveCount(0)
})

test('phone story previews are keyboard accessible and resume the original example', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
  await pausePlayback(page)
  await demo.getByRole('button', { name: 'In Buffer', exact: true }).click()
  const story = demo
    .locator('.flow-schedule')
    .getByRole('button', { name: 'A tour stage comes through town' })
  await story.focus()
  await story.press('Enter')
  const active = demo.locator('.flow-post[data-selected="true"]')
  await expect(active).toBeFocused()
  await expect(active).toContainText('The national tour’s fourth stage')
  await expect(
    demo.getByRole('heading', { name: 'It writes a post for each channel.' }),
  ).toBeVisible()
  await active.getByRole('button', { name: 'First story' }).click()
  await expect(active).toBeFocused()
  await expect(active).toContainText('A coastal gravel route opens')
  await demo.getByRole('button', { name: 'Your posts', exact: true }).click()
  await demo
    .locator('.flow-story-results')
    .getByRole('button', { name: 'The city adds 12 km of bike lanes' })
    .click()
  await expect(active).toContainText('Safer routes into the centre')
  await demo.getByRole('button', { name: 'Resume walkthrough', exact: true }).click()
  await expect(active).toContainText('A coastal gravel route opens')
  await expect(demo.locator('.flow-player')).toContainText(/playing/i)
})

test('duplicate evidence pauses playback and Escape returns to the same run', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
  await pausePlayback(page)
  await page.clock.fastForward(resolveAt(3) + 300)
  const trigger = demo.getByRole('button', {
    name: 'The bike lane plan is approved: why it was skipped',
  })
  await trigger.click()
  const detail = page.getByRole('dialog', { name: 'Already shared. Skipped this time.' })
  await expect(detail).toBeVisible()
  await expect(detail).toContainText('Previous post, illustrative example')
  await expect(detail).toContainText('The council has approved its plan')
  await expect(detail.getByRole('button', { name: 'Close duplicate explanation' })).toBeFocused()
  const progress = await demo
    .getByRole('slider', { name: 'Walkthrough progress' })
    .getAttribute('aria-valuenow')
  await page.clock.runFor(5000)
  await expect(demo.getByRole('slider', { name: 'Walkthrough progress' })).toHaveAttribute(
    'aria-valuenow',
    progress!,
  )
  await page.keyboard.press('Escape')
  await expect(detail).not.toBeVisible()
  await expect(demo).toBeVisible()
  await expect(trigger).toBeFocused()
  await expect(demo.locator('.flow-player')).toContainText(/paused/i)
})

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1360, height: 900 },
]) {
  test(`Read instead scrolls past the launcher to the step-by-step run at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: viewport.width === 390 ? 'reduce' : 'no-preference' })
    await page.goto('/')
    const launcher = page.locator('.flow-launch-action')
    await launcher.click()
    const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
    await demo.getByRole('button', { name: 'Read instead' }).click()
    await expect(demo).not.toBeVisible()
    const reading = page.getByRole('heading', { name: 'One run, step by step.' })
    await expect(reading).toBeFocused()
    // The heading lands just below the sticky header, not underneath it.
    const header = (await page.locator('.landing-header').boundingBox())!
    const headerBottom = header.y + header.height
    await expect
      .poll(async () => (await reading.boundingBox())!.y)
      .toBeLessThanOrEqual(headerBottom + 40)
    expect((await reading.boundingBox())!.y).toBeGreaterThanOrEqual(headerBottom)
    // Scrolled past: the launcher is above the page or hidden behind the header.
    expect((await launcher.boundingBox())!.y + (await launcher.boundingBox())!.height).toBeLessThan(
      headerBottom,
    )
    await expect(
      page.getByRole('heading', { name: 'Answer a few quick questions.' }),
    ).toBeInViewport()
  })
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`hero demo link opens directly and restores focus at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.clock.install()
    await page.goto('/')
    await expect(page.locator('#start')).toHaveAttribute('data-enhanced', 'true')
    const watch = page.getByRole('link', { name: 'Watch the demo' })
    await watch.click()
    const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
    await expect(demo).toBeVisible()
    await pausePlayback(page)
    await page.clock.runFor(T.PLAYBOOK + 1000)
    await demo.getByRole('button', { name: 'Close walkthrough' }).click()
    await expect(watch).toBeFocused()
    await watch.click()
    await expect(demo.locator('.flow-stages li[aria-current="step"]')).toContainText('The playbook')
    await expect(page).not.toHaveURL(/#run$/)
  })
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
]) {
  test(`cursor lands on submit while research candidates arrive separately at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport)
    await page.clock.install()
    await page.goto('/')
    await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
    const demo = page.getByRole('dialog', { name: 'Dispatchlet walkthrough' })
    await pausePlayback(page)
    await page.clock.runFor(T.POSTING - 400)
    await expect(demo.locator('.flow-cursor')).toHaveCount(0)
    const posting = demo.locator(
      '.setup-question:not(.setup-sizer) .setup-block[data-checked="true"]',
      {
        hasText: 'Schedule them',
      },
    )
    await expect(posting).toHaveCount(0)
    const cursor = demo.locator('.flow-cursor')
    // The pointer lands on the button's arrow, so the label stays readable.
    const submit = demo.locator('.flow-submit-icon')
    for (let step = 0; step < 30; step++) {
      if (await cursor.isVisible()) break
      await page.clock.runFor(100)
    }
    await expect(cursor).toBeVisible()
    // The pointer only moves once every question is answered.
    await expect(demo.locator('.setup-answers dd[data-revealed="true"]')).toHaveCount(7)
    let arrived = false
    let travelled = false
    for (let step = 0; step < 16; step++) {
      const button = (await submit.boundingBox())!
      const pointer = (await cursor.boundingBox())!
      const dx = Math.abs(pointer.x + 3 - (button.x + button.width / 2))
      const dy = Math.abs(pointer.y + 2 - (button.y + button.height / 2))
      const clicked = ((await demo.locator('.flow-submit').getAttribute('class')) ?? '').includes(
        'is-clicked',
      )
      // The cursor moves about 7px per sample, so the test checks it travelled, then sits on the arrow at the click.
      if (!clicked) {
        if (dx > 10) travelled = true
      } else {
        expect(dx).toBeLessThan(2)
        expect(dy).toBeLessThan(2)
        arrived = true
        break
      }
      await page.clock.runFor(50)
    }
    expect(travelled).toBe(true)
    expect(arrived).toBe(true)
    const second = Number(
      await demo
        .getByRole('slider', { name: 'Walkthrough progress' })
        .getAttribute('aria-valuenow'),
    )
    await page.clock.runFor(T.CANDIDATE_START - 1000 - second * 1000)
    const rows = demo.locator('.flow-candidates li')
    const geometry = await rows.evaluateAll((nodes) =>
      nodes.map((n) => n.getBoundingClientRect().y),
    )
    await expect(demo.locator('.flow-candidates li[data-revealed="true"]')).toHaveCount(0)
    for (let step = 0; step < 8; step++) {
      if ((await demo.locator('.flow-candidates li[data-revealed="true"]').count()) === 1) break
      await page.clock.runFor(200)
    }
    for (let count = 1; count <= 5; count++) {
      await expect(demo.locator('.flow-candidates li[data-revealed="true"]')).toHaveCount(count)
      expect(
        await rows.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().y)),
      ).toEqual(geometry)
      if (count < 5) await page.clock.runFor(T.CANDIDATE_INTERVAL)
    }
  })
}

test('the progress bar seeks like a video by click, drag and keyboard', async ({ page }) => {
  // Below the desktop layout there is no opening view transition, which never settles under the
  // fake clock (it fakes animation frames too). The scrubber is the same at every width.
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  const bar = demo.getByRole('slider', { name: 'Walkthrough progress' })
  const box = (await bar.boundingBox())!
  // Clicking halfway jumps to the middle of the run and keeps playing.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(bar).toHaveAttribute('aria-valuenow', String((T.DURATION / 2000) | 0))
  await expect(demo.getByRole('button', { name: 'Pause walkthrough' })).toBeVisible()
  // Dragging to the end shows the final frame.
  const open = (await bar.boundingBox())!
  await page.mouse.move(open.x + open.width / 2, open.y + open.height / 2)
  await page.mouse.down()
  await page.mouse.move(open.x + open.width + 20, open.y + open.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(bar).toHaveAttribute('aria-valuenow', String(T.DURATION / 1000))
  await expect(demo.locator('.flow-receipt')).toContainText('Scheduled 6 posts.')
  // Keyboard: Home goes back to the start, arrows step a second at a time.
  await bar.focus()
  await page.keyboard.press('Home')
  await expect(bar).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(bar).toHaveAttribute('aria-valuenow', '2')
})

test('demo columns are tab stops only when they have something to scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await page.clock.runFor(T.DURATION + 100)
  const columns = demo.locator('.flow-workspace, .flow-context, .flow-scene > .flow-panel')
  // Everything fits on a large screen, so no column needs to take focus.
  await expect(columns.and(page.locator('[tabindex="0"]'))).toHaveCount(0)
  // On a short screen the columns scroll, so keyboard users can reach and scroll them.
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(columns.and(page.locator('[tabindex="0"]'))).not.toHaveCount(0)
})

test('playback speed changes how fast the walkthrough runs and is remembered', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  const progress = demo.getByRole('slider', { name: 'Walkthrough progress' })
  await demo.getByRole('combobox', { name: 'Speed' }).selectOption('2')
  // A little over five seconds, since playback advances once per animation frame.
  await page.clock.runFor(5050)
  await expect(progress).toHaveAttribute('aria-valuenow', '10')
  await demo.getByRole('button', { name: 'Close walkthrough' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('combobox', { name: 'Speed' })).toHaveValue('2')
})

test('K pauses and resumes the walkthrough and the arrow keys skip five seconds', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Play the demo', exact: true }).click()
  const demo = page.getByRole('dialog')
  await pausePlayback(page)
  const progress = demo.getByRole('slider', { name: 'Walkthrough progress' })
  await page.keyboard.press('k')
  await expect(demo.getByRole('button', { name: 'Resume walkthrough' })).toBeVisible()
  await demo.locator('.flow-workspace').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(progress).toHaveAttribute('aria-valuenow', '10')
  await page.keyboard.press('ArrowLeft')
  await expect(progress).toHaveAttribute('aria-valuenow', '5')
  await page.keyboard.press('k')
  await expect(demo.getByRole('button', { name: 'Pause walkthrough' })).toBeVisible()
})
