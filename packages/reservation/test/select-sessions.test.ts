import { describe, expect, it } from 'vitest'

import {
  asksSeveralSessions,
  selectSessions,
} from '../src/server/registration-placement'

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

  it('are one only, where the event is attended in one session', () => {
    const one = { ...event, attendance: 'one-session' as const }
    expect(selectSessions(one, ['s2']).map((s) => s.id)).toEqual(['s2'])
    expect(() => selectSessions(one, ['s1', 's2'])).toThrow(
      expect.objectContaining({
        data: { refusal: { key: 'reservation.refusals.oneSessionOnly' } },
      }),
    )
  })

  it('stay as held, where the registration is older than the event’s one session', () => {
    const one = { ...event, attendance: 'one-session' as const }
    const held = ['s1', 's2']
    expect(selectSessions(one, ['s2', 's1'], held).map((s) => s.id)).toEqual([
      's2',
      's1',
    ])
    expect(selectSessions(one, ['s2'], held).map((s) => s.id)).toEqual(['s2'])
    expect(() => selectSessions(one, ['s1', 's2'], ['s1'])).toThrow(
      expect.objectContaining({
        data: { refusal: { key: 'reservation.refusals.oneSessionOnly' } },
      }),
    )
  })

  it('are several of an event attended in one only where staff give them', () => {
    const one = { ...event, attendance: 'one-session' as const }
    expect(asksSeveralSessions(one, ['s1', 's2'])).toBe(true)
    expect(asksSeveralSessions(one, ['s1', 's2'], ['s2', 's1'])).toBe(false)
    expect(asksSeveralSessions(one, ['s1'])).toBe(false)
    expect(asksSeveralSessions(event, ['s1', 's2'])).toBe(false)
    expect(
      selectSessions(one, ['s1', 's2'], [], true).map((s) => s.id),
    ).toEqual(['s1', 's2'])
    // Still each of the event's, named once.
    expect(() => selectSessions(one, ['s1', 's1'], [], true)).toThrow(
      expect.objectContaining({
        data: { refusal: { key: 'reservation.refusals.sessionGone' } },
      }),
    )
  })
})
