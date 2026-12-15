import { describe, expect, it } from 'vitest'

import { hasSideEffectsDisabled } from '../src/payload/side-effects'

describe('hasSideEffectsDisabled', () => {
  it('is the shared key, or the hook’s own older one', () => {
    expect(hasSideEffectsDisabled({ disableSideEffects: true })).toBe(true)
    expect(
      hasSideEffectsDisabled({ newsletterSkip: true }, 'newsletterSkip'),
    ).toBe(true)
    expect(hasSideEffectsDisabled({ newsletterSkip: true })).toBe(false)
    expect(hasSideEffectsDisabled({}, 'newsletterSkip')).toBe(false)
    expect(hasSideEffectsDisabled(undefined)).toBe(false)
  })
})
