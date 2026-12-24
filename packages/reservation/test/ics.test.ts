import { describe, expect, it } from 'vitest'

import { buildIcsCalendar, buildIcsEvent } from '../src/lib/ics'

describe('buildIcsEvent', () => {
  it('renders one event with escaped text and UTC stamps', () => {
    const ics = buildIcsEvent({
      description: 'Line one\nline two, with a comma; and a semicolon',
      end: '2026-10-02T09:00:00.000Z',
      location: 'The House',
      start: '2026-10-01T15:30:00.000Z',
      summary: 'Stay at The House',
      uid: 'stay-1@site',
    })
    expect(ics).toContain('BEGIN:VCALENDAR\r\n')
    expect(ics).toContain('DTSTART:20261001T153000Z')
    expect(ics).toContain('DTEND:20261002T090000Z')
    expect(ics).toContain('SUMMARY:Stay at The House')
    // A semicolon is escaped too: the old `'\;'` was a bare `;` in
    // JavaScript, so the file broke a reader on the first one.
    expect(ics).toContain(
      'DESCRIPTION:Line one\\nline two\\, with a comma\\; and a semicolon',
    )
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
  })

  it("writes a time at a place on that place's clock, naming its zone", () => {
    const ics = buildIcsEvent({
      end: '2026-11-03T03:00:00.000Z',
      start: '2026-11-03T01:00:00.000Z',
      summary: 'An evening talk',
      timezone: 'America/Chicago',
      uid: 'registration-1@site',
    })
    // 7 pm in Chicago, on the day the clocks have just gone back.
    expect(ics).toContain('DTSTART;TZID=America/Chicago:20261102T190000')
    expect(ics).toContain('DTEND;TZID=America/Chicago:20261102T210000')
    expect(ics).toMatch(/^DTSTAMP:\d{8}T\d{6}Z$/m)
    // The zone's rules beside it, once, before the event.
    expect(ics.split('BEGIN:VTIMEZONE')).toHaveLength(2)
    expect(ics.indexOf('BEGIN:VTIMEZONE')).toBeLessThan(
      ics.indexOf('BEGIN:VEVENT'),
    )
    expect(ics).toContain('TZID:America/Chicago\r\n')
    expect(ics).toContain('TZNAME:CDT')
    expect(ics).toContain('TZNAME:CST')
  })

  it('names a zone by the name the event gives it, an old alias too', () => {
    const ics = buildIcsEvent({
      end: '2026-10-08T17:00:00.000Z',
      start: '2026-10-08T15:00:00.000Z',
      summary: 'A morning class',
      timezone: 'Asia/Calcutta',
      uid: 'registration-2@site',
    })
    expect(ics).toContain('DTSTART;TZID=Asia/Calcutta:20261008T203000')
    expect(ics).toContain('TZID:Asia/Calcutta\r\n')
    expect(ics).not.toContain('Asia/Kolkata')
  })

  it('writes no VTIMEZONE for an event in UTC', () => {
    const ics = buildIcsEvent({
      end: '2026-10-02T09:00:00.000Z',
      start: '2026-10-01T15:30:00.000Z',
      summary: 'Stay',
      uid: 'stay-2@site',
    })
    expect(ics).not.toContain('VTIMEZONE')
    expect(ics).not.toContain('X-WR-TIMEZONE')
  })
})

describe('buildIcsCalendar', () => {
  it.each(['America/Chicago', 'UTC', 'Asia/Calcutta'])(
    'holds the zone %s where it has no entry, since a calendar holds one part at least',
    (timezone) => {
      const ics = buildIcsCalendar({
        entries: [],
        name: 'Example Organization',
        timezone,
      } as never)
      expect(ics.split('BEGIN:VTIMEZONE')).toHaveLength(2)
      expect(ics).toContain(`\r\nTZID:${timezone}\r\n`)
      expect(ics).toMatch(/BEGIN:(STANDARD|DAYLIGHT)\r\n/)
      expect(ics).not.toContain('BEGIN:VEVENT')
    },
  )

  it('names no zone of its own beside an entry', () => {
    const entry = {
      end: '2026-10-02T09:00:00.000Z',
      start: '2026-10-01T15:30:00.000Z',
      summary: 'A talk',
      uid: 'talk@site',
    }
    const now = '2026-09-01T00:00:00.000Z'
    expect(
      buildIcsCalendar({
        entries: [entry],
        now,
        timezone: 'America/Chicago',
      } as never),
    ).toBe(buildIcsCalendar({ entries: [entry], now }))
  })

  it('is the same file at every reading while its entries stay the same', () => {
    const entries = [
      {
        end: '2026-10-01T17:00:00.000Z',
        modified: '2026-09-01T00:00:00.000Z',
        start: '2026-10-01T15:00:00.000Z',
        summary: 'A talk',
        uid: 'event-1-session-1@site',
      },
    ]
    expect(buildIcsCalendar({ entries, now: '2026-09-23T00:00:00.000Z' })).toBe(
      buildIcsCalendar({ entries, now: '2026-09-24T00:00:00.000Z' }),
    )
  })

  it('renders a named calendar of entries, a cancelled one said so, long lines folded', () => {
    const ics = buildIcsCalendar({
      entries: [
        {
          end: '2026-10-01T17:00:00.000Z',
          modified: '2026-09-01T00:00:00.000Z',
          start: '2026-10-01T15:00:00.000Z',
          summary: 'A talk',
          uid: 'event-1-session-1@site',
          url: 'https://site.example/en/events/a-talk',
        },
        {
          cancelled: true,
          end: '2026-10-08T17:00:00.000Z',
          start: '2026-10-08T15:00:00.000Z',
          summary: 'A'.repeat(100),
          timezone: 'Asia/Kolkata',
          uid: 'event-2-session-1@site',
        },
      ],
      name: 'Example Organization: events',
      now: '2026-09-23T00:00:00.000Z',
    })
    // Without an organizer, a file may name no method (RFC 5546, 3.2.1).
    expect(ics).not.toContain('METHOD')
    expect(ics).toContain('X-WR-CALNAME:Example Organization: events')
    // How often a subscriber's calendar is asked to read it again.
    expect(ics).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H')
    expect(ics).toContain('X-PUBLISHED-TTL:PT1H')
    // Dated by its last change, and by the reading where that is not known.
    expect(ics.match(/^DTSTAMP:.*$/gm)).toEqual([
      'DTSTAMP:20260901T000000Z',
      'DTSTAMP:20260923T000000Z',
    ])
    expect(ics).toContain('LAST-MODIFIED:20260901T000000Z')
    expect(ics).toMatch(
      /^URL[^:\r\n]*:https:\/\/site\.example\/en\/events\/a-talk$/m,
    )
    expect(ics).toContain('STATUS:CONFIRMED')
    expect(ics).toContain('STATUS:CANCELLED')
    expect(ics).toContain(`SUMMARY:${'A'.repeat(66)}\r\n ${'A'.repeat(34)}`)
    expect(ics.split('BEGIN:VEVENT')).toHaveLength(3)
    // An entry with no zone keeps UTC; one at a place, its clock.
    expect(ics).toContain('DTSTART:20261001T150000Z')
    expect(ics).toContain('DTSTART;TZID=Asia/Kolkata:20261008T203000')
    expect(ics.split('BEGIN:VTIMEZONE')).toHaveLength(2)
    expect(ics).toContain('TZID:Asia/Kolkata\r\n')
  })
})
