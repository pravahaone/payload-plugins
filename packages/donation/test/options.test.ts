import { describe, expect, it } from 'vitest'

import { withOverride } from '@pravahaone/shared/payload'

import { resolveDonationOptions } from '../src/options'

const access = { manageDonations: () => false, readDonations: () => false }

describe('the currency', () => {
  it('is usd unless the app says, one donations take, in either case', () => {
    expect(resolveDonationOptions({ access }).currency).toBe('usd')
    expect(resolveDonationOptions({ access, currency: 'GBP' }).currency).toBe(
      'gbp',
    )
    expect(() => resolveDonationOptions({ access, currency: 'jpy' })).toThrow(
      /usd, eur, gbp, cad/,
    )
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
