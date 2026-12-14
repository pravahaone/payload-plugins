import { describe, expect, it } from 'vitest'

import { withOverride } from '@pravahaone/shared/payload'

import { resolveDonationOptions } from '../src/options'

const access = { manageDonations: () => false, readDonations: () => false }

describe('the currency', () => {
  it('is usd unless the app says, any ISO 4217 code, in either case', () => {
    expect(resolveDonationOptions({ access }).currency).toBe('usd')
    expect(resolveDonationOptions({ access, currency: 'GBP' }).currency).toBe(
      'gbp',
    )
    expect(resolveDonationOptions({ access, currency: 'inr' }).currency).toBe(
      'inr',
    )
    expect(resolveDonationOptions({ access, currency: 'jpy' }).currency).toBe(
      'jpy',
    )
  })

  it('refuses a code that is not a currency, naming the plugin', () => {
    expect(() => resolveDonationOptions({ access, currency: 'euro' })).toThrow(
      /^donation: currency must be an ISO 4217 currency code/,
    )
  })
})

describe('the amounts the donate page offers', () => {
  it('are 25, 50, 100 and 250 of the currency unless the app says', () => {
    expect(resolveDonationOptions({ access }).presetAmounts).toEqual([
      25, 50, 100, 250,
    ])
  })

  it('are the app’s own, in whole units of its currency', () => {
    expect(
      resolveDonationOptions({
        access,
        currency: 'inr',
        presetAmounts: [500, 1000, 2500],
      }).presetAmounts,
    ).toEqual([500, 1000, 2500])
  })

  it('refuses an empty list, a fraction and an amount below one', () => {
    for (const presetAmounts of [[], [10, 2.5], [0, 10], [-5]]) {
      expect(() => resolveDonationOptions({ access, presetAmounts })).toThrow(
        /presetAmounts/,
      )
    }
  })
})

describe('who is told of a payment that failed', () => {
  it('is nobody where the plugin has not run, and whom the app names', async () => {
    const args = { payload: {} as never }
    expect(
      await resolveDonationOptions({ access }).notify.failedPayments(args),
    ).toEqual([])
    const failedPayments = () => ['ledger@example.org']
    expect(
      resolveDonationOptions({ access, notify: { failedPayments } }).notify
        .failedPayments,
    ).toBe(failedPayments)
  })
})

describe('the receipt’s issuer', () => {
  it('is none unless the app names one, and names its legal name', () => {
    expect(resolveDonationOptions({ access }).issuer).toBe(null)
    expect(
      resolveDonationOptions({
        access,
        receipt: { issuer: { legalName: 'Example Organization, Inc.' } },
      }).issuer,
    ).toEqual({ legalName: 'Example Organization, Inc.' })
    expect(() =>
      resolveDonationOptions({
        access,
        receipt: { issuer: { legalName: ' ' } },
      }),
    ).toThrow(/legalName/)
  })

  it('refuses a signature file that is not there', () => {
    expect(() =>
      resolveDonationOptions({
        access,
        receipt: {
          issuer: {
            legalName: 'Example Organization, Inc.',
            signature: '/no/such.png',
          },
        },
      }),
    ).toThrow(/does not exist/)
  })

  it('refuses a signature path that is not absolute', () => {
    expect(() =>
      resolveDonationOptions({
        access,
        receipt: {
          issuer: {
            legalName: 'Example Organization, Inc.',
            signature: 'signature.png',
          },
        },
      }),
    ).toThrow(/absolute path/)
  })
})

describe('an override', () => {
  const donations = { fields: [], slug: 'donations' }

  it("returns the collection as the app's function would have it", async () => {
    const changed = await withOverride(
      'donation',
      donations,
      ({ defaultCollection }) => ({
        ...defaultCollection,
        admin: { group: 'Giving' },
      }),
    )
    expect(changed.admin?.group).toBe('Giving')
  })

  it('leaves the collection as built where the app gave none', async () => {
    expect(await withOverride('donation', donations, undefined)).toBe(donations)
  })

  it('refuses one that renames the collection', async () => {
    await expect(
      withOverride('donation', donations, ({ defaultCollection }) => ({
        ...defaultCollection,
        slug: 'gifts',
      })),
    ).rejects.toThrow('name it by its slug')
  })
})
