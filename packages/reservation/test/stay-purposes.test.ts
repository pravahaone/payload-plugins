import { describe, expect, it } from 'vitest'

import { isStayPurpose, STAY_PURPOSES } from '../src/lib/stay-purposes'

describe('isStayPurpose', () => {
  it('accepts every listed value and nothing else', () => {
    for (const purpose of STAY_PURPOSES) {
      expect(isStayPurpose(purpose.value)).toBe(true)
    }
    expect(isStayPurpose('holiday')).toBe(false)
    expect(isStayPurpose(undefined)).toBe(false)
  })
})
