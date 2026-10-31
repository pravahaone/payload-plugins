import { describe, expect, it } from 'vitest'

import { minutesBetweenRuns } from '../src/policy'

describe('the minutes a privacy policy promises between two bank feed reads', () => {
  it('are read off the schedule, seconds field and all', () => {
    expect(minutesBetweenRuns('0 7 * * * *')).toBe(60)
    expect(minutesBetweenRuns('0 */15 * * * *')).toBe(15)
    expect(minutesBetweenRuns('0 0 */2 * * *')).toBe(120)
    // Twice a day, unevenly: the same answer at any hour.
    expect(minutesBetweenRuns('0 0 9,17 * * *')).toBe(480)
  })
})
