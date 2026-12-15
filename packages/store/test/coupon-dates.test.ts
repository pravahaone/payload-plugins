import { describe, expect, it } from 'vitest'

import { getCouponRefusal } from '../src/server/quote'

const coupon = (dates: { validFrom?: string; validUntil?: string }) =>
  ({ active: true, code: 'NEWYEAR', ...dates }) as never

describe("a coupon's dates", () => {
  it('hold through the whole of their last day on the site’s clock', () => {
    // 11 PM on 31 December in Chicago.
    const evening = new Date('2027-01-01T05:00:00.000Z')
    expect(
      getCouponRefusal(
        coupon({ validUntil: '2026-12-31T12:00:00.000Z' }),
        null,
        evening,
        0,
        'America/Chicago',
      ),
    ).toBeUndefined()
    expect(
      getCouponRefusal(
        coupon({ validUntil: '2026-12-30T12:00:00.000Z' }),
        null,
        evening,
        0,
        'America/Chicago',
      ),
    ).toBe('expired')
  })

  it('open at the start of their first day on the site’s clock', () => {
    // 9 AM on 1 December in Sydney.
    const morning = new Date('2026-11-30T22:00:00.000Z')
    expect(
      getCouponRefusal(
        coupon({ validFrom: '2026-12-01T12:00:00.000Z' }),
        null,
        morning,
        0,
        'Australia/Sydney',
      ),
    ).toBeUndefined()
  })
})
