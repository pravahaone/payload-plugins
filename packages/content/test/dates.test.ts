import { describe, expect, it } from 'vitest'

import { monthOf, startOfPeriod } from '../src/records/dates'
import { MARKED_LANGUAGE_OPTIONS } from '../src/records/languages'

describe('a date as far as it is known', () => {
  it('is kept as the first day of the period its precision names, at noon UTC', () => {
    const picked = '1921-03-14T12:00:00.000Z'
    expect(startOfPeriod(picked, 'day')).toBe(picked)
    expect(startOfPeriod(picked, 'month')).toBe('1921-03-01T12:00:00.000Z')
    expect(startOfPeriod(picked, 'year')).toBe('1921-01-01T12:00:00.000Z')
    expect(startOfPeriod(null, 'year')).toBeUndefined()
    expect(startOfPeriod('not a date', 'day')).toBeUndefined()
  })

  it('keeps its month for this month in any year, and none where only the year is known', () => {
    expect(monthOf('1921-03-14T12:00:00.000Z', 'day')).toBe(3)
    expect(monthOf('1900-06-01T12:00:00.000Z', 'month')).toBe(6)
    expect(monthOf('1857-01-01T12:00:00.000Z', 'year')).toBeNull()
    expect(monthOf(null, 'day')).toBeNull()
  })
})

describe('the languages a text may be marked in', () => {
  it('are none unless the site names its own', () => {
    expect(MARKED_LANGUAGE_OPTIONS).toEqual([])
  })
})
