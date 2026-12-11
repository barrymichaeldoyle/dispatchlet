import { describe, expect, it } from 'vitest'
import { balancedLines, CARD_WIDTH, wrap } from './card'

const width = CARD_WIDTH - 2 * 88

describe('how a card breaks its lines', () => {
  const headline = "Mercedes clinch 2026 constructors' title in São Paulo as Norris wins"

  it('evens the lines out so the last is not one stranded word', () => {
    const greedy = wrap(headline, 'grotesk', 600, 132, width)
    const balanced = balancedLines(headline, 'grotesk', 600, 132, width)
    expect(balanced).toHaveLength(greedy.length)
    expect(balanced.at(-1)!.split(' ').length).toBeGreaterThan(1)
  })

  it('keeps the breaks a person typed', () => {
    expect(balancedLines('Mercedes clinch\nthe title', 'grotesk', 600, 60, width)).toEqual([
      'Mercedes clinch',
      'the title',
    ])
  })
})
