import { describe, expect, it } from 'vitest'

import { withinSelfServiceWindow } from '../src/lib/window'

const HOUR = 60 * 60 * 1000

describe('withinSelfServiceWindow', () => {
  const now = new Date('2026-09-17T12:00:00Z')

  it('is open while the start is further away than the deadline', () => {
    expect(
      withinSelfServiceWindow(new Date(now.getTime() + 49 * HOUR), 48, now),
    ).toBe(true)
    expect(
      withinSelfServiceWindow(new Date(now.getTime() + 47 * HOUR), 48, now),
    ).toBe(false)
  })

  it('accepts an ISO string and refuses an unparseable start', () => {
    expect(
      withinSelfServiceWindow(
        new Date(now.getTime() + 72 * HOUR).toISOString(),
        48,
        now,
      ),
    ).toBe(true)
    expect(withinSelfServiceWindow('not a date', 48, now)).toBe(false)
  })
})
