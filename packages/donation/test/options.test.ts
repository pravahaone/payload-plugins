import { describe, expect, it } from 'vitest'

import { applyCollectionOverride } from '@pravahaone/shared/payload'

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

describe('the fee a donor may cover', () => {
  it("is offered at Stripe's standard rate unless the app says", () => {
    expect(resolveDonationOptions({ access }).processingFee).toEqual({
      fixed: 30,
      percent: 2.9,
      recurringPercent: 0.7,
    })
  })

  it('is offered at the rates the app gives, each left out at the standard one', () => {
    expect(
      resolveDonationOptions({
        access,
        processingFee: { fixed: 30, percent: 2.2, recurringPercent: 0.7 },
      }).processingFee,
    ).toEqual({ fixed: 30, percent: 2.2, recurringPercent: 0.7 })
    expect(
      resolveDonationOptions({ access, processingFee: { percent: 2.2 } })
        .processingFee,
    ).toEqual({ fixed: 30, percent: 2.2, recurringPercent: 0.7 })
    expect(
      resolveDonationOptions({ access, processingFee: {} }).processingFee,
    ).toEqual({ fixed: 30, percent: 2.9, recurringPercent: 0.7 })
  })

  it('is not offered where the app says false', () => {
    expect(
      resolveDonationOptions({ access, processingFee: false }).processingFee,
    ).toBeNull()
  })

  it('refuses a percent outside 0 to 20, naming the rate', () => {
    for (const percent of [-1, 21, Number.NaN]) {
      expect(() =>
        resolveDonationOptions({ access, processingFee: { percent } }),
      ).toThrow(/^donation: `processingFee.percent` must be/)
    }
    for (const recurringPercent of [-0.1, 25]) {
      expect(() =>
        resolveDonationOptions({ access, processingFee: { recurringPercent } }),
      ).toThrow(/^donation: `processingFee.recurringPercent` must be/)
    }
  })

  it('refuses a fixed amount that is not whole or is below 0', () => {
    for (const fixed of [2.5, -30]) {
      expect(() =>
        resolveDonationOptions({ access, processingFee: { fixed } }),
      ).toThrow(/^donation: `processingFee.fixed` must be/)
    }
  })

  it('takes the edges: 0 and 20 percent, and nothing fixed', () => {
    expect(
      resolveDonationOptions({
        access,
        processingFee: { fixed: 0, percent: 20, recurringPercent: 0 },
      }).processingFee,
    ).toEqual({ fixed: 0, percent: 20, recurringPercent: 0 })
  })
})

describe('an override', () => {
  const donations = { fields: [], slug: 'donations' }

  it("returns the collection as the app's function would have it", async () => {
    const changed = await applyCollectionOverride(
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
    expect(
      await applyCollectionOverride('donation', donations, undefined),
    ).toBe(donations)
  })

  it('refuses one that renames the collection', async () => {
    await expect(
      applyCollectionOverride(
        'donation',
        donations,
        ({ defaultCollection }) => ({
          ...defaultCollection,
          slug: 'renamed-donations',
        }),
      ),
    ).rejects.toThrow('name it by its slug')
  })
})

describe("the fonts a site's letters and receipts are drawn in", () => {
  it('are none unless the site names some, so the built-in font draws them', () => {
    expect(resolveDonationOptions({ access }).letter.fonts).toEqual([])
  })

  it("are the site's, in its order", () => {
    const fonts = [
      { family: 'Noto Sans', src: '/fonts/NotoSans-Regular.ttf' },
      { family: 'Noto Sans JP', src: '/fonts/NotoSansJP-Regular.ttf' },
    ]
    expect(
      resolveDonationOptions({ access, letter: { fonts } }).letter.fonts,
    ).toEqual(fonts)
  })

  it('stop the start where a font has no family or no file', () => {
    for (const font of [
      { family: '', src: '/fonts/NotoSans-Regular.ttf' },
      { family: 'Noto Sans', src: ' ' },
    ])
      expect(() =>
        resolveDonationOptions({ access, letter: { fonts: [font] } }),
      ).toThrow(/^donation: `letter\.fonts\[0\]` needs a family and a file/)
  })
})
