import { describe, expect, it } from 'vitest'

import { buildScanPath, parseScannedTicketCode } from '../src/lib'
import { getCheckInOpenTime, getCurrentSession } from '../src/lib/check-in'

const day = (date: string, from: string, to: string) => ({
  endTime: `${date}T${to}:00:00.000Z`,
  id: `${date}-${from}`,
  startTime: `${date}T${from}:00:00.000Z`,
})

// Three days of one event, stored out of order.
const sessions = [
  day('2026-10-04', '09', '12'),
  day('2026-10-03', '09', '12'),
  day('2026-10-05', '09', '12'),
]

describe('the session a desk is working', () => {
  it('is the one under way', () => {
    expect(
      getCurrentSession(sessions, new Date('2026-10-04T10:30:00.000Z')),
    ).toBe('2026-10-04-09')
  })

  it('is the next to start between sessions and before the first', () => {
    expect(
      getCurrentSession(sessions, new Date('2026-10-04T13:00:00.000Z')),
    ).toBe('2026-10-05-09')
    expect(
      getCurrentSession(sessions, new Date('2026-10-01T08:00:00.000Z')),
    ).toBe('2026-10-03-09')
  })

  it('is the last that ran once all are over, and none of none', () => {
    expect(
      getCurrentSession(sessions, new Date('2026-10-06T08:00:00.000Z')),
    ).toBe('2026-10-05-09')
    expect(getCurrentSession([], new Date())).toBeNull()
  })
})

describe('a ticket’s scanned path', () => {
  it('carries no locale, for the scanning phone’s language to choose', () => {
    expect(buildScanPath('RSV-93AF2C1B19FEDCBA-93AF2C1B19')).toBe(
      '/events/check-in/RSV-93AF2C1B19FEDCBA-93AF2C1B19',
    )
  })
})

describe('a code read by the camera', () => {
  const code = 'RSV-93AF2C1B19FEDCBA-93AF2C1B19'

  it('is the ticket in its URL, on any app, with or without a locale', () => {
    expect(
      parseScannedTicketCode(`https://example.org/events/check-in/${code}`),
    ).toBe(code)
    expect(
      parseScannedTicketCode(
        `http://localhost:3000/es/events/check-in/${code}?view=ticket`,
      ),
    ).toBe(code)
    expect(
      parseScannedTicketCode(
        `https://example.org/events/check-in/${code.toLowerCase()}`,
      ),
    ).toBe(code)
    expect(parseScannedTicketCode(` ${code} `)).toBe(code)
  })

  it('is nothing for anything that is not a ticket', () => {
    expect(
      parseScannedTicketCode('https://example.org/events/check-in/42'),
    ).toBeNull()
    expect(
      parseScannedTicketCode(`https://example.org/events/check-in/${code}/qr`),
    ).toBeNull()
    expect(
      parseScannedTicketCode(`https://example.org/check-in/${code}`),
    ).toBeNull()
    expect(parseScannedTicketCode('https://example.org/donate')).toBeNull()
    expect(parseScannedTicketCode('WIFI:S:hall;T:WPA;P:secret;;')).toBeNull()
    expect(parseScannedTicketCode('RSV-NOTAREALCODE')).toBeNull()
  })
})

describe("a session's check-in", () => {
  it('opens its window before the start', () => {
    expect(getCheckInOpenTime('2026-10-04T15:30:00.000Z', 60)).toBe(
      '2026-10-04T14:30:00.000Z',
    )
    expect(getCheckInOpenTime('2026-10-04T15:30:00.000Z', 0)).toBe(
      '2026-10-04T15:30:00.000Z',
    )
  })
})
