import { describe, expect, it } from 'vitest'

import { formatDateTime, formatDateTimeRange } from '../src'

// Half past seven in the evening in Chicago (CDT, UTC−5) is half past
// midnight the next day in UTC, and six in the morning in Kolkata.
const evening = '2026-10-04T00:30:00.000Z'

// ICU's spaces vary by version (a thin space round a range's dash, a
// narrow no-break space before AM and PM); what is read is the words.
const plain = (text: string) => text.replace(/\s/gu, ' ')

describe('a moment on a zone’s clock', () => {
  it('is written in the zone given, whatever zone renders it', () => {
    const chicago = formatDateTime(evening, 'en-US', 'America/Chicago')
    expect(chicago).toContain('October 3, 2026')
    expect(chicago).toContain('7:30')
    expect(chicago).toContain('PM')
    const kolkata = formatDateTime(evening, 'en-US', 'Asia/Kolkata', {
      dateStyle: 'long',
    })
    expect(kolkata).toBe('October 4, 2026')
  })

  it('names its zone beside a time, and no zone beside a day', () => {
    expect(plain(formatDateTime(evening, 'en-US', 'America/Chicago'))).toBe(
      'October 3, 2026 at 7:30 PM CDT',
    )
    // A zone with no abbreviation in the language is its offset.
    expect(
      plain(
        formatDateTime(evening, 'en-US', 'Asia/Kolkata', {
          timeStyle: 'short',
        }),
      ),
    ).toBe('6:00 AM GMT+5:30')
    expect(
      formatDateTime(evening, 'en-US', 'America/Chicago', {
        dateStyle: 'medium',
      }),
    ).toBe('Oct 3, 2026')
  })

  it('writes a span with its zone once', () => {
    expect(
      plain(
        formatDateTimeRange(
          evening,
          '2026-10-04T02:00:00.000Z',
          'en-US',
          'America/Chicago',
          { dateStyle: 'full', timeStyle: 'short' },
        ),
      ),
    ).toBe('Saturday, October 3, 2026, 7:30 – 9:00 PM CDT')
  })
})

describe('every platform language', () => {
  it('writes a moment with its zone in each', () => {
    for (const locale of ['en', 'es', 'fr', 'hi', 'bn', 'ta', 'te']) {
      expect(
        formatDateTime('2026-09-28T14:05:00Z', locale, 'America/New_York'),
      ).not.toBe('')
    }
  })
})
