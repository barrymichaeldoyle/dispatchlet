// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { clearSetupDraft, readSetupDraft, saveSetupDraft, START_ANSWERS } from './setup-draft'
const draft = {
  answers: { ...START_ANSWERS, research: 'Local food news', channelIds: ['channel-one'] },
  index: 2,
  touched: ['channelIds' as const],
}
beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
test('restores answers, progress and edited fields for the same account only', () => {
  expect(saveSetupDraft('one', draft)).toBe(true)
  expect(readSetupDraft('one')).toMatchObject(draft)
  expect(readSetupDraft('two')).toBeNull()
  expect(clearSetupDraft('one')).toBe(true)
  expect(readSetupDraft('one')).toBeNull()
})
test('ignores corrupt or outdated saved data', () => {
  localStorage.setItem('dispatchlet:setup:one', '{broken')
  expect(readSetupDraft('one')).toBeNull()
  saveSetupDraft('one', draft)
  const saved = JSON.parse(localStorage.getItem('dispatchlet:setup:one')!)
  saved.answers.time = '99:99'
  localStorage.setItem('dispatchlet:setup:one', JSON.stringify(saved))
  expect(readSetupDraft('one')).toBeNull()
})
test('expires a draft after seven days', () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
  saveSetupDraft('one', draft)
  clock.mockReturnValue(1000 + 8 * 86_400_000)
  expect(readSetupDraft('one')).toBeNull()
  expect(localStorage.getItem('dispatchlet:setup:one')).toBeNull()
})
test('reports blocked storage without breaking the form', () => {
  vi.stubGlobal('localStorage', {
    setItem: () => {
      throw new Error('Storage blocked')
    },
  })
  expect(saveSetupDraft('one', draft)).toBe(false)
})
