import { describe, expect, it } from 'vitest'

import { mergeGuestSuggestions } from '../src/lib/guest-suggestions'

describe('mergeGuestSuggestions', () => {
  it('lists related people first, then earlier names in their order, each name once', () => {
    expect(
      mergeGuestSuggestions(
        [
          { id: 7, name: 'Ana Pérez' },
          { id: 8, name: 'ana pérez' },
        ],
        [
          { ageGroup: 'minor', name: 'Leo Pérez' },
          { ageGroup: 'adult', gender: 'female', name: ' ANA   Pérez ' },
          { ageGroup: 'adult', name: 'Leo  pérez' },
          { name: '   ' },
        ],
      ),
    ).toEqual([
      { account: 7, ageGroup: 'adult', gender: 'female', name: 'Ana Pérez' },
      { ageGroup: 'minor', name: 'Leo Pérez' },
    ])
  })

  it('keeps an earlier name a plain name when no related person has it', () => {
    expect(mergeGuestSuggestions([], [{ name: 'Mia' }])).toEqual([
      { name: 'Mia' },
    ])
  })
})
