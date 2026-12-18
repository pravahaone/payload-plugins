import { describe, expect, it } from 'vitest'

import { expandToWholeDays } from '../src/blocks/listing/items'

/**
 * What Payload's date picker stores for a day picked on 1 and 31 December:
 * `setHours(12 - offset, 0)` keeps whole hours only, so 12:00Z in a
 * whole-hour zone, 11:30Z in Kolkata, St John's or Adelaide, 11:15Z in
 * Kathmandu (replayed with node under each TZ).
 */
const picked = (time: string) => ({
  from: `2026-12-01T${time}Z`,
  until: `2026-12-31T${time}Z`,
})

describe("a listing's window picked in a half-hour or 45-minute zone", () => {
  it('runs over the same whole days as one picked in a whole-hour zone', () => {
    const zone = 'Asia/Kolkata'
    const whole = expandToWholeDays(picked('12:00:00.000'), zone)
    // Control: a whole-hour editor's days are stretched to the site's days.
    expect(whole).toEqual({
      from: '2026-11-30T18:30:00.000Z',
      until: '2026-12-31T18:29:59.999Z',
    })
    expect
      .soft(expandToWholeDays(picked('11:30:00.000'), zone), '11:30Z')
      .toEqual(whole)
    expect
      .soft(expandToWholeDays(picked('11:15:00.000'), zone), '11:15Z')
      .toEqual(whole)
  })
})
