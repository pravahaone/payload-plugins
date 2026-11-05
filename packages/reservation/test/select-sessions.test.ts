import { describe, expect, it } from 'vitest'

import { selectSessions } from '../src/server/registration-placement'

const session = (id: string) => ({
  capacity: 10,
  endTime: '2026-10-04T12:00:00.000Z',
  endTime_tz: 'UTC' as const,
  id,
  startTime: '2026-10-04T09:00:00.000Z',
  startTime_tz: 'UTC' as const,
})

const event = {
  attendance: 'whole-event' as const,
  sessions: [session('s1'), session('s2')],
}

describe('the sessions a registration asks for', () => {
  it('are each of the event’s, in the order asked', () => {
    expect(selectSessions(event, ['s2', 's1']).map((s) => s.id)).toEqual([
      's2',
      's1',
    ])
  })

  it('refuse a session named twice, which would hold a seat per copy', () => {
    expect(() => selectSessions(event, ['s1', 's1'])).toThrow(
      expect.objectContaining({
        data: { refusal: { key: 'reservation.refusals.sessionGone' } },
      }),
    )
    expect(() =>
      selectSessions({ ...event, attendance: 'any-sessions' }, ['s1', 's1']),
    ).toThrow()
  })
})
