import { describe, expect, it } from 'vitest'

import {
  DONATION_SEGMENT,
  donationPath,
  giftYearOf,
  giftZoneOf,
  isDonationCurrency,
  isOrganizationsOwn,
  isRecurringDonationStatus,
  receiptingEntityIdOf,
} from '../src/lib'

describe('donation lib', () => {
  it('names the supported currencies and recurring statuses', () => {
    expect(isDonationCurrency('gbp')).toBe(true)
    expect(isDonationCurrency('inr')).toBe(false)
    expect(isRecurringDonationStatus('active')).toBe(true)
    expect(isRecurringDonationStatus('nonsense')).toBe(false)
  })

  it('builds locale-prefixed paths under the one segment', () => {
    expect(donationPath('en')).toBe(`/en/${DONATION_SEGMENT}`)
    expect(donationPath('es', 'donate')).toBe(`/es/${DONATION_SEGMENT}/donate`)
  })

  it('reads a gift’s day and year where it was given', () => {
    // Half past nine on New Year's Eve in Los Angeles is the new year in UTC.
    const eve = { donatedAt: '2027-01-01T05:30:00.000Z' }
    expect(giftYearOf({ ...eve, timeZone: 'America/Los_Angeles' })).toBe(2026)
    expect(giftYearOf({ ...eve, timeZone: null })).toBe(2027)
    expect(giftYearOf({ ...eve, timeZone: 'Mars/Olympus' })).toBe(2027)
    expect(giftZoneOf({ timeZone: 'Asia/Tokyo' }, 'UTC')).toBe('Asia/Tokyo')
    expect(giftZoneOf({ timeZone: undefined }, 'Europe/London')).toBe(
      'Europe/London',
    )
  })

  it('names the legal entity that receipts a gift', () => {
    const byLocation = (location: unknown) =>
      location === 2 ? '6' : location === undefined ? '5' : null
    expect(receiptingEntityIdOf({ receiptingEntity: 7 }, byLocation)).toBe('7')
    expect(receiptingEntityIdOf({ location: 2 }, byLocation)).toBe('6')
    expect(receiptingEntityIdOf({}, byLocation)).toBe('5')
    expect(receiptingEntityIdOf({ location: 3 }, byLocation)).toBeNull()
    const fund = { location: 2, receiptedBy: 'donor-advised-fund' }
    expect(isOrganizationsOwn(fund)).toBe(false)
    expect(receiptingEntityIdOf(fund, byLocation)).toBeNull()
    expect(isOrganizationsOwn({ receiptedBy: 'organization' })).toBe(true)
  })
})
