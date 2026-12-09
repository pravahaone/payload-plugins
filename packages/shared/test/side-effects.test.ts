import { describe, expect, it } from 'vitest'

import { sideEffectsDisabled } from '../src/payload/side-effects'

describe('sideEffectsDisabled', () => {
  it('is the shared key, or the hook’s own older one', () => {
    expect(sideEffectsDisabled({ disableSideEffects: true })).toBe(true)
    expect(
      sideEffectsDisabled({ newsletterSkip: true }, 'newsletterSkip'),
    ).toBe(true)
    expect(sideEffectsDisabled({ newsletterSkip: true })).toBe(false)
    expect(sideEffectsDisabled({}, 'newsletterSkip')).toBe(false)
    expect(sideEffectsDisabled(undefined)).toBe(false)
  })
})
