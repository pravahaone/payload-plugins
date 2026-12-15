import { describe, expect, it } from 'vitest'

import { applyCollectionOverride } from '@pravahaone/shared/payload'

import { EXAMPLE_BANK } from '../dev/bank'
import { createIncomingPaymentsCollection } from '../src/inbox/create-incoming-payments-collection'
import { resolvePaymentOptions } from '../src/options'

const access = {
  managePaymentInstructions: () => false,
  reconcilePayments: () => false,
}

describe('the currency', () => {
  it('is usd unless the app says, a three-letter code in either case', () => {
    expect(resolvePaymentOptions({ access }).currency).toBe('usd')
    expect(resolvePaymentOptions({ access, currency: 'EUR' }).currency).toBe(
      'eur',
    )
    expect(() => resolvePaymentOptions({ access, currency: 'euro' })).toThrow(
      /currency/,
    )
    expect(() => resolvePaymentOptions({ access, currency: 'xyz' })).toThrow(
      /currency/,
    )
  })
})

describe("the bank's exports", () => {
  it('are none unless the app passes a profile, and the inbox then offers no import', () => {
    const none = resolvePaymentOptions({ access })
    expect(none.bank.profiles.size).toBe(0)
    expect(
      createIncomingPaymentsCollection(none).admin?.components,
    ).toBeUndefined()

    const one = resolvePaymentOptions({
      access,
      bank: { profiles: [EXAMPLE_BANK] },
    })
    expect([...one.bank.profiles.keys()]).toEqual(['example-bank'])
    expect(
      createIncomingPaymentsCollection(one).admin?.components?.listMenuItems,
    ).toHaveLength(1)
  })
})

describe("the bank's timings", () => {
  it('are three business days, an hourly read and a daily flag unless the app says', () => {
    expect(resolvePaymentOptions({ access }).bank).toMatchObject({
      schedule: { flagUnfound: '0 45 14 * * *', read: '0 7 * * * *' },
      unfoundAfterBusinessDays: 3,
    })
    expect(
      resolvePaymentOptions({
        access,
        bank: {
          schedule: { read: '0 */15 * * * *' },
          unfoundAfterBusinessDays: 5,
        },
      }).bank,
    ).toMatchObject({
      schedule: { flagUnfound: '0 45 14 * * *', read: '0 */15 * * * *' },
      unfoundAfterBusinessDays: 5,
    })
    expect(() =>
      resolvePaymentOptions({ access, bank: { unfoundAfterBusinessDays: 0 } }),
    ).toThrow(/unfoundAfterBusinessDays/)
    expect(() =>
      resolvePaymentOptions({
        access,
        bank: { unfoundAfterBusinessDays: 1.5 },
      }),
    ).toThrow(/unfoundAfterBusinessDays/)
  })
})

describe('the bank feed schedules', () => {
  it('are refused at boot when croner cannot read them', () => {
    expect(() =>
      resolvePaymentOptions({
        access,
        bank: { schedule: { read: 'every hour' } },
      }),
    ).toThrow(/bank\.schedule\.read is not a cron pattern/)
    expect(
      resolvePaymentOptions({
        access,
        bank: { schedule: { read: '0 15 * * * *' } },
      }).bank.schedule.read,
    ).toBe('0 15 * * * *')
  })
})

describe('an override', () => {
  const reports = { fields: [], slug: 'payment-reports' }

  it("returns the collection as the app's function would have it", async () => {
    const changed = await applyCollectionOverride(
      'payment',
      reports,
      ({ defaultCollection }) => ({
        ...defaultCollection,
        admin: { group: 'Money' },
      }),
    )
    expect(changed.admin?.group).toBe('Money')
  })

  it('refuses one that renames the collection', async () => {
    await expect(
      applyCollectionOverride('payment', reports, ({ defaultCollection }) => ({
        ...defaultCollection,
        slug: 'reports',
      })),
    ).rejects.toThrow('name it by its slug')
  })
})
