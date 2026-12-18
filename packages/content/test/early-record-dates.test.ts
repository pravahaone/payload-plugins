import { describe, expect, it } from 'vitest'

import { getStartOfPeriod } from '../src/records/dates'

/**
 * `getStartOfPeriod` keeps a year from 0 to 99, which `Date.UTC` would read
 * as 1900 to 1999: a record dated in year 50 stays in year 50.
 */
describe('a date in years 0 to 99', () => {
  it('keeps the year at every precision', () => {
    const picked = '0050-03-14T12:00:00.000Z'
    expect.soft(getStartOfPeriod(picked, 'day'), 'day').toBe(picked)
    expect
      .soft(getStartOfPeriod(picked, 'month'), 'month')
      .toBe('0050-03-01T12:00:00.000Z')
    expect
      .soft(getStartOfPeriod(picked, 'year'), 'year')
      .toBe('0050-01-01T12:00:00.000Z')
    expect
      .soft(getStartOfPeriod('0099-12-31T12:00:00.000Z', 'day'), 'year 99')
      .toBe('0099-12-31T12:00:00.000Z')
  })
})
