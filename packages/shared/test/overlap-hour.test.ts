import { afterEach, describe, expect, it } from 'vitest'

import { getInstantInZone } from '../src/zones'

/**
 * A clock time in the fall-back hour, which New York's clocks pass twice,
 * gives the same instant whatever zone the server process runs in.
 */

const saved = process.env.TZ

afterEach(() => {
  process.env.TZ = saved
})

const readIn = (processZone: string) => {
  process.env.TZ = processZone
  return getInstantInZone(
    '2026-11-01',
    '01:30',
    'America/New_York',
  ).toISOString()
}

describe('an overlap hour', () => {
  it('reads as one instant on every host', () => {
    const answers = Object.fromEntries(
      ['UTC', 'America/Chicago', 'Europe/Berlin', 'America/New_York'].map(
        (zone) => [zone, readIn(zone)],
      ),
    )
    // Precondition: the process zone really switched.
    process.env.TZ = 'America/Chicago'
    expect(new Date('2026-07-01T12:00:00Z').getTimezoneOffset()).toBe(300)
    expect
      .soft(
        new Set(Object.values(answers)).size,
        `answers by process zone: ${JSON.stringify(answers)}`,
      )
      .toBe(1)
    // The earlier of the two passes, in daylight time.
    expect(answers.UTC).toBe('2026-11-01T05:30:00.000Z')
  })
})
