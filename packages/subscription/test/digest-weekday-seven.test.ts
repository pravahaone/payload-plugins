import { describe, expect, it } from 'vitest'

import { getLatestDigestSlot } from '../src/digests/digest-schedule'
import { resolveSubscriptionOptions } from '../src/options'

/**
 * A site writes `digest: { weekday: 7 }` for Sunday, as cron and ISO
 * weekdays do. Either the plugin refuses it at start-up, naming the option,
 * or the weekly digest finds its slot within the last week. It does not
 * spin through the whole date range and throw a date error.
 */
describe('a digest weekday of 7', () => {
  it('is refused at start-up, or finds a weekly slot within a week', () => {
    let digest: { hour: number; weekday: number }
    try {
      digest = resolveSubscriptionOptions({
        access: {} as never,
        collections: ['posts'],
        digest: { weekday: 7 },
      }).digest
    } catch (refusal) {
      // A refusal at start-up is the right answer, if it names the option.
      expect(String(refusal)).toMatch(/digest|weekday/)
      return
    }

    // Wednesday 16 September 2026, noon UTC.
    const at = new Date('2026-09-16T12:00:00Z')
    let slot: unknown
    try {
      slot = getLatestDigestSlot('weekly', at, digest, 'UTC')
    } catch (error) {
      slot = error
    }
    expect(slot).toBeInstanceOf(Date)
    const daysBack = (at.getTime() - (slot as Date).getTime()) / 86_400_000
    expect(daysBack).toBeGreaterThanOrEqual(0)
    expect(daysBack).toBeLessThanOrEqual(7)
    // Sunday, as 7 means in cron.
    expect((slot as Date).getUTCDay()).toBe(0)
  }, 120_000)
})
