import { describe, expect, it } from 'vitest'

import { isWithinSelfServiceWindow } from '../src/lib/is-within-self-service-window'

const HOUR = 60 * 60 * 1000

describe('isWithinSelfServiceWindow', () => {
  const now = new Date('2026-09-17T12:00:00Z')

  it('is open while the start is further away than the deadline', () => {
    expect(
      isWithinSelfServiceWindow(new Date(now.getTime() + 49 * HOUR), 48, now),
    ).toBe(true)
    expect(
      isWithinSelfServiceWindow(new Date(now.getTime() + 47 * HOUR), 48, now),
    ).toBe(false)
  })

  it('accepts an ISO string and refuses an unparseable start', () => {
    expect(
      isWithinSelfServiceWindow(
        new Date(now.getTime() + 72 * HOUR).toISOString(),
        48,
        now,
      ),
    ).toBe(true)
    expect(isWithinSelfServiceWindow('not a date', 48, now)).toBe(false)
  })
})
