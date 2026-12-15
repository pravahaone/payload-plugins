import { describe, expect, it } from 'vitest'

import { houseSectionOf } from '../src/lib/stay-check-in'

const stamp = { at: '2026-10-02T15:00:00.000Z', by: 'Coordinator' }

/** A stay booked from one evening to another, on Chicago's clock. */
const row = (overrides: Record<string, unknown> = {}) => ({
  // 6 p.m. in Chicago on the 2nd, to 10 a.m. on the 4th.
  arrival: '2026-10-02T23:00:00.000Z',
  checkedIn: null,
  checkedOut: null,
  departure: '2026-10-04T15:00:00.000Z',
  status: 'confirmed',
  ...overrides,
})

const CHICAGO = 'America/Chicago'

describe('where a stay stands on a day', () => {
  it('is arriving from its first day until the guest comes', () => {
    expect(houseSectionOf(row(), '2026-10-01', CHICAGO)).toBeNull()
    expect(houseSectionOf(row(), '2026-10-02', CHICAGO)).toBe('arriving')
    // Late, and still expected.
    expect(houseSectionOf(row(), '2026-10-03', CHICAGO)).toBe('arriving')
    // A stay still waiting for a room is among the arrivals, for the panel.
    expect(
      houseSectionOf(row({ status: 'pending' }), '2026-10-02', CHICAGO),
    ).toBe('arriving')
  })

  it('is staying once the guest is in, and leaving on the last day or after it', () => {
    const inHouse = row({ checkedIn: stamp })
    expect(houseSectionOf(inHouse, '2026-10-03', CHICAGO)).toBe('staying')
    expect(houseSectionOf(inHouse, '2026-10-04', CHICAGO)).toBe('leaving')
    // Overstaying, and still to be checked out.
    expect(houseSectionOf(inHouse, '2026-10-05', CHICAGO)).toBe('leaving')
  })

  it('is nowhere once closed, gone or past its last day unarrived', () => {
    expect(
      houseSectionOf(
        row({ checkedIn: stamp, checkedOut: stamp, status: 'completed' }),
        '2026-10-04',
        CHICAGO,
      ),
    ).toBeNull()
    expect(
      houseSectionOf(row({ status: 'cancelled' }), '2026-10-02', CHICAGO),
    ).toBeNull()
    expect(
      houseSectionOf(row({ status: 'no-show' }), '2026-10-02', CHICAGO),
    ).toBeNull()
    expect(houseSectionOf(row(), '2026-10-05', CHICAGO)).toBeNull()
  })
})
