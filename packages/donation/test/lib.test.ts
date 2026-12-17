import { describe, expect, it } from 'vitest'

import {
  DONATION_SEGMENT,
  buildDonationPath,
  getDonationYear,
  getDonationTimezone,
  isReceiptedByOrganization,
  isRecurringDonationStatus,
  getReceiptingEntityId,
} from '../src/lib'

describe('donation lib', () => {
  it('names the recurring statuses', () => {
    expect(isRecurringDonationStatus('active')).toBe(true)
    expect(isRecurringDonationStatus('nonsense')).toBe(false)
  })

  it('builds locale-prefixed paths under the one segment', () => {
    expect(buildDonationPath('en')).toBe(`/en/${DONATION_SEGMENT}`)
    expect(buildDonationPath('es', 'donate')).toBe(
      `/es/${DONATION_SEGMENT}/donate`,
    )
  })

  it('reads a donation’s day and year where it was made', () => {
    // Half past nine on New Year's Eve in Los Angeles is the new year in UTC.
    const eve = { donatedAt: '2027-01-01T05:30:00.000Z' }
    expect(getDonationYear({ ...eve, timezone: 'America/Los_Angeles' })).toBe(
      2026,
    )
    expect(getDonationYear({ ...eve, timezone: null })).toBe(2027)
    expect(getDonationYear({ ...eve, timezone: 'Mars/Olympus' })).toBe(2027)
    // A raw offset is no place's zone: noon UTC on 1 January stays there.
    expect(
      getDonationYear({
        donatedAt: '2027-01-01T12:00:00.000Z',
        timezone: '-23:59',
      }),
    ).toBe(2027)
    expect(getDonationTimezone({ timezone: 'Asia/Tokyo' }, 'UTC')).toBe(
      'Asia/Tokyo',
    )
    expect(getDonationTimezone({ timezone: undefined }, 'Europe/London')).toBe(
      'Europe/London',
    )
  })

  it('names the legal entity that receipts a donation', () => {
    const byLocation = (location: unknown) =>
      location === 2 ? '6' : location === undefined ? '5' : null
    expect(getReceiptingEntityId({ receiptingEntity: 7 }, byLocation)).toBe('7')
    expect(getReceiptingEntityId({ location: 2 }, byLocation)).toBe('6')
    expect(getReceiptingEntityId({}, byLocation)).toBe('5')
    expect(getReceiptingEntityId({ location: 3 }, byLocation)).toBeNull()
    const fund = { location: 2, receiptedBy: 'donor-advised-fund' }
    expect(isReceiptedByOrganization(fund)).toBe(false)
    expect(getReceiptingEntityId(fund, byLocation)).toBeNull()
    expect(isReceiptedByOrganization({ receiptedBy: 'organization' })).toBe(
      true,
    )
  })
})
