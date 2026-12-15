import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

import { resolveEmailTheme } from '@pravahaone/payload-messaging/email'
import { deliverEmail } from '@pravahaone/payload-messaging/server'
import { stripeAdapter } from '@pravahaone/payload-payment/stripe'

import {
  donationOptionsStore,
  resolveDonationOptions,
  type DonationOptions,
} from '../src/options'
import { sendReceiptNow } from '../src/server/send-receipt-now'
import { donationStripeWebhooks } from '../src/stripe/webhooks'

vi.mock('@pravahaone/payload-messaging/server', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-messaging/server')>()),
  deliverEmail: vi.fn(),
  buildSiteEmailContext: async (_payload: unknown, locale: string) => ({
    site: {
      locale,
      name: 'Example Organization',
      url: 'https://site.example',
    },
    theme: resolveEmailTheme(),
  }),
}))
vi.mock('../src/server/send-receipt-now', () => ({ sendReceiptNow: vi.fn() }))

type Row = { collection: string; data: Record<string, unknown> }
type Query = {
  collection: string
  where?: { processorReference?: { equals: string } }
}

const access = { manageDonations: () => false, readDonations: () => false }

/** A request over a database that keeps what is created, with a main location; the site's `notify` and currency where it gives them. */
const requestOver = (
  rows: Row[],
  notify?: DonationOptions['notify'],
  currency?: string,
) => {
  const config = {
    custom: {},
    routes: { admin: '/admin' },
    serverURL: 'https://site.example',
  }
  donationOptionsStore.remember(
    config as never,
    resolveDonationOptions({ access, currency, notify }),
  )
  const matching = ({ collection, where }: Query) =>
    collection === 'locations'
      ? [{ id: 1 }]
      : collection === 'recurring-donations' || collection === 'donations'
        ? rows
            .filter(
              (row) =>
                row.collection === collection &&
                row.data.processorReference ===
                  where?.processorReference?.equals,
            )
            .map((row) => row.data)
        : []
  return {
    payload: {
      config,
      count: async ({ collection }: { collection: string }) => ({
        totalDocs: rows.filter((row) => row.collection === collection).length,
      }),
      create: async (row: Row) => {
        rows.push(row)
        return { id: rows.length, ...row.data }
      },
      db: {},
      find: async (query: Query) => ({ docs: matching(query) }),
      kv: (() => {
        const kept = new Map<string, unknown>()
        return {
          get: async (key: string) => kept.get(key) ?? null,
          set: async (key: string, value: unknown) => void kept.set(key, value),
        }
      })(),
      findOne: async (query: Query) => matching(query)[0] ?? null,
      logger: { error: vi.fn(), warn: vi.fn() },
    },
  } as unknown as PayloadRequest
}

const BEGAN = Date.UTC(2026, 11, 29, 20) / 1000
const CLEARED = Date.UTC(2027, 0, 4, 15) / 1000

/** A guest's one-time donation of $500 by bank debit, as its checkout session. */
const session = (payment_status: 'paid' | 'unpaid') => ({
  amount_total: 50_000,
  created: BEGAN,
  currency: 'usd',
  customer_details: { email: 'donor@example.org', name: 'A Donor' },
  id: 'cs_1',
  metadata: { paymentType: 'donation' },
  mode: 'payment',
  payment_intent: 'pi_1',
  payment_status,
})

describe('the donation webhooks', () => {
  let rows: Row[]
  const getData = (collection: string) =>
    rows.filter((row) => row.collection === collection).map((row) => row.data)

  beforeEach(() => {
    rows = []
    vi.mocked(deliverEmail).mockReset()
  })

  it('date a donation when its charge was made, not when its event arrives', async () => {
    const stripe = {
      paymentIntents: {
        retrieve: async () => ({
          latest_charge: {
            created: BEGAN,
            id: 'ch_1',
            payment_method_details: { type: 'us_bank_account' },
          },
        }),
      },
    }
    await donationStripeWebhooks['checkout.session.async_payment_succeeded']!({
      event: { created: CLEARED, data: { object: session('paid') } },
      req: requestOver(rows),
      stripe,
    } as never)
    expect(getData('donations')).toMatchObject([
      { amount: 50_000, donatedAt: new Date(BEGAN * 1000).toISOString() },
    ])
  })

  it('record and receipt a donation in rupees on a site that takes them', async () => {
    const stripe = {
      paymentIntents: {
        retrieve: async () => ({
          latest_charge: {
            created: BEGAN,
            id: 'ch_1',
            payment_method_details: { type: 'card' },
          },
        }),
      },
    }
    vi.mocked(sendReceiptNow).mockClear()
    const rupees = {
      ...session('paid'),
      amount_total: 250_000,
      currency: 'inr',
    }
    await donationStripeWebhooks['checkout.session.completed']!({
      event: { created: BEGAN, data: { object: rupees } },
      req: requestOver(rows, undefined, 'inr'),
      stripe,
    } as never)
    expect(getData('donations')).toMatchObject([
      { amount: 250_000, currency: 'inr' },
    ])
    expect(sendReceiptNow).toHaveBeenCalledTimes(1)
  })

  it('record nothing for a charge in a code that is not a currency, and still answer', async () => {
    const req = requestOver(rows)
    const unknown = { ...session('paid'), currency: 'xyz' }
    await donationStripeWebhooks['checkout.session.completed']!({
      event: { created: BEGAN, data: { object: unknown } },
      req,
      stripe: {},
    } as never)
    expect(rows).toEqual([])
    expect(req.payload.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ reportedCurrency: 'xyz' }),
    )
  })

  it('tell the donor and the payments inbox of a debit that failed, once', async () => {
    const failed = { created: CLEARED, data: { object: session('unpaid') } }
    const deliver = () =>
      donationStripeWebhooks['checkout.session.async_payment_failed']!({
        event: failed,
        req: requestOver(rows),
      } as never)
    await deliver()
    await deliver()
    expect(getData('incoming-payments')).toMatchObject([
      {
        amount: 50_000,
        kind: 'refund',
        payer: { email: 'donor@example.org', name: 'A Donor' },
        reference: 'pi_1',
        sourceKey: 'pi_1:failed',
      },
    ])
    expect(deliverEmail).toHaveBeenCalledOnce()
    expect(vi.mocked(deliverEmail).mock.calls[0]![1]).toMatchObject({
      subject: 'Your donation to Example Organization did not go through',
      text: expect.stringContaining('$500.00'),
      to: 'donor@example.org',
    })
  })

  it('tell the staff the app names of a debit that failed, once each', async () => {
    const failed = { created: CLEARED, data: { object: session('unpaid') } }
    const deliver = () =>
      donationStripeWebhooks['checkout.session.async_payment_failed']!({
        event: failed,
        req: requestOver(rows, {
          failedPayments: () => [
            'ledger@example.org',
            '',
            'ledger@example.org',
          ],
        }),
      } as never)
    await deliver()
    await deliver()
    const toStaff = vi
      .mocked(deliverEmail)
      .mock.calls.map(([, message]) => message)
      .filter(({ to }) => to === 'ledger@example.org')
    expect(toStaff).toHaveLength(1)
    expect(toStaff[0]).toMatchObject({
      subject: 'A donation of $500.00 failed to clear (pi_1)',
    })
    for (const said of [
      'A Donor',
      'donor@example.org',
      '$500.00 (USD)',
      'December 29, 2026',
      'pi_1',
      'https://site.example/admin/collections/incoming-payments/1',
    ]) {
      expect(toStaff[0]!.text).toContain(said)
    }
    expect(deliverEmail).toHaveBeenCalledTimes(2)
  })

  it('record a debit that failed though its notice to staff does not go', async () => {
    vi.mocked(deliverEmail).mockImplementation(async (_payload, { to }) => {
      if (to === 'ledger@example.org') throw new Error('the provider refused')
    })
    for (const failedPayments of [
      () => ['ledger@example.org'],
      () => {
        throw new Error('nobody could be read')
      },
    ]) {
      rows = []
      const req = requestOver(rows, { failedPayments })
      await donationStripeWebhooks['checkout.session.async_payment_failed']!({
        event: { created: CLEARED, data: { object: session('unpaid') } },
        req,
      } as never)
      expect(getData('incoming-payments')).toHaveLength(1)
      expect(req.payload.logger.error).toHaveBeenCalledOnce()
    }
    expect(
      vi
        .mocked(deliverEmail)
        .mock.calls.filter(([, { to }]) => to === 'donor@example.org'),
    ).toHaveLength(2)
  })
})

describe('a charge of a recurring donation that fails', () => {
  const RETRY = Date.UTC(2027, 0, 7, 15) / 1000
  /** A donor's $25 a month, as its row. */
  const recurring = {
    collection: 'recurring-donations',
    data: {
      amount: 2500,
      email: 'donor@example.org',
      id: 7,
      name: 'A Donor',
      processorReference: 'sub_1',
    },
  }
  /** A month's invoice whose charge failed, as Stripe's event tells it. */
  const failed = (attempt_count: number, subscription = 'sub_1') => ({
    created: CLEARED,
    data: {
      object: {
        amount_due: 2500,
        attempt_count,
        currency: 'usd',
        id: 'in_1',
        next_payment_attempt: attempt_count === 1 ? RETRY : null,
        parent: { subscription_details: { subscription } },
      },
    },
  })
  const staff = { failedPayments: () => ['ledger@example.org'] }
  let rows: Row[]

  beforeEach(() => {
    rows = [recurring]
    vi.mocked(deliverEmail).mockReset()
  })

  it('tells the staff the app names, on its first attempt', async () => {
    await donationStripeWebhooks['invoice.payment_failed']!({
      event: failed(1),
      req: requestOver(rows, staff),
    } as never)
    // The site writes to nobody else, and raises no line: only the row is there.
    expect(deliverEmail).toHaveBeenCalledOnce()
    expect(rows).toEqual([recurring])
    const [, message] = vi.mocked(deliverEmail).mock.calls[0]!
    expect(message).toMatchObject({
      subject: "A recurring donation's charge of $25.00 failed (in_1)",
      to: 'ledger@example.org',
    })
    for (const said of [
      'A Donor',
      'donor@example.org',
      '$25.00 (USD)',
      'The first attempt',
      'January 4, 2027',
      'Stripe is to try again on January 7, 2027',
      'in_1',
      'https://site.example/admin/collections/recurring-donations/7',
    ]) {
      expect(message.text).toContain(said)
    }
  })

  it('does not tell them again when Stripe delivers the failure again', async () => {
    const req = requestOver(rows, staff)
    for (let delivery = 0; delivery < 2; delivery += 1) {
      await donationStripeWebhooks['invoice.payment_failed']!({
        event: failed(1),
        req,
      } as never)
    }
    expect(deliverEmail).toHaveBeenCalledOnce()
  })

  it('does not tell them again when a later attempt fails', async () => {
    const req = requestOver(rows, staff)
    for (const attempt of [2, 3]) {
      await donationStripeWebhooks['invoice.payment_failed']!({
        event: failed(attempt),
        req,
      } as never)
    }
    expect(deliverEmail).not.toHaveBeenCalled()
  })

  it('is left alone where no recurring donation is its invoice’s', async () => {
    const oneOff = failed(1)
    Object.assign(oneOff.data.object, { parent: null })
    const req = requestOver(rows, staff)
    for (const event of [failed(1, 'sub_another'), oneOff]) {
      await donationStripeWebhooks['invoice.payment_failed']!({
        event,
        req,
      } as never)
    }
    expect(deliverEmail).not.toHaveBeenCalled()
    expect(rows).toEqual([recurring])
    expect(req.payload.logger.warn).not.toHaveBeenCalled()
  })

  it('answers Stripe though its notice to staff does not go', async () => {
    vi.mocked(deliverEmail).mockRejectedValue(new Error('the provider refused'))
    for (const failedPayments of [
      () => ['ledger@example.org'],
      () => {
        throw new Error('nobody could be read')
      },
    ]) {
      const req = requestOver(rows, { failedPayments })
      await donationStripeWebhooks['invoice.payment_failed']!({
        event: failed(1),
        req,
      } as never)
      expect(req.payload.logger.error).toHaveBeenCalledOnce()
    }
  })
})

describe('a recurring donation the donor cancels', () => {
  /** What the row is given when Stripe says the subscription changed. */
  const written = async (canceled_at: null | number) => {
    const update = vi.fn(async (_: { data: unknown }) => ({ errors: [] }))
    const subscription = { canceled_at, id: 'sub_1', status: 'active' }
    await donationStripeWebhooks['customer.subscription.updated']!({
      event: { data: { object: subscription } },
      req: { payload: { findOne: async () => ({ id: 1 }), update } },
      stripe: { subscriptions: { retrieve: async () => subscription } },
    } as never)
    return update.mock.calls[0]?.[0].data
  }

  it('keeps the day its cancelling was asked, while it runs out its period', async () => {
    expect(await written(BEGAN)).toEqual({
      canceledAt: '2026-12-29T20:00:00.000Z',
      status: 'active',
    })
  })

  it('loses that day when the donor takes the cancelling back', async () => {
    expect(await written(null)).toEqual({ canceledAt: null, status: 'active' })
  })
})

/**
 * With Stripe's Adaptive Pricing on, a donor abroad pays in their own
 * currency, while the session, the payment intent and the events stay in
 * the site's. The donation is recorded and receipted in the site's currency
 * and amount, never in what the donor's card was charged.
 */
describe('a donor abroad who pays in their own currency', () => {
  /** What the donor paid: 46.50 euros for a 50-dollar donation. */
  const presentment_details = {
    presentment_amount: 4650,
    presentment_currency: 'eur',
  }
  /** The charge behind the payment, in the site's currency, as Stripe reads it. */
  const stripe = {
    paymentIntents: {
      retrieve: async (id: string) => ({
        amount: 5000,
        currency: 'usd',
        id,
        latest_charge: {
          amount: 5000,
          created: BEGAN,
          currency: 'usd',
          id: 'ch_abroad',
          payment_method_details: { type: 'card' },
          presentment_details,
        },
        presentment_details,
      }),
    },
  }
  let rows: Row[]
  const donations = () =>
    rows.filter((row) => row.collection === 'donations').map((row) => row.data)

  beforeEach(() => {
    rows = []
    vi.mocked(sendReceiptNow).mockClear()
  })

  it('records and receipts a one-time donation once, in the session’s currency and amount', async () => {
    const paid = {
      ...session('paid'),
      amount_total: 5000,
      payment_intent: 'pi_abroad',
      presentment_details,
    }
    const req = requestOver(rows)
    // Stripe may deliver the event twice.
    for (let delivery = 0; delivery < 2; delivery += 1) {
      await donationStripeWebhooks['checkout.session.completed']!({
        event: { created: BEGAN, data: { object: paid } },
        req,
        stripe,
      } as never)
    }
    expect(donations()).toEqual([
      expect.objectContaining({ amount: 5000, currency: 'usd' }),
    ])
    expect(sendReceiptNow).toHaveBeenCalledOnce()
    expect(vi.mocked(sendReceiptNow).mock.calls[0]![0].donation).toMatchObject({
      amount: 5000,
      currency: 'usd',
    })
  })

  it('records and receipts a monthly donation’s charge once, in the invoice’s currency and amount', async () => {
    rows.push({
      collection: 'recurring-donations',
      data: {
        amount: 5000,
        currency: 'usd',
        email: 'donor@example.org',
        id: 7,
        name: 'A Donor',
        processorReference: 'sub_abroad',
      },
    })
    // A monthly charge is recorded from its paid invoice. The plugin takes
    // no `payment_intent.succeeded`, whose amount would be the same.
    expect(donationStripeWebhooks['payment_intent.succeeded']).toBeUndefined()
    const invoice = {
      amount_paid: 5000,
      billing_reason: 'subscription_cycle',
      currency: 'usd',
      id: 'in_abroad',
      parent: { subscription_details: { subscription: 'sub_abroad' } },
      payments: { data: [{ payment: { payment_intent: 'pi_monthly' } }] },
    }
    const req = requestOver(rows)
    for (let delivery = 0; delivery < 2; delivery += 1) {
      await donationStripeWebhooks['invoice.paid']!({
        event: { created: BEGAN, data: { object: invoice } },
        req,
        stripe,
      } as never)
    }
    expect(donations()).toEqual([
      expect.objectContaining({
        amount: 5000,
        currency: 'usd',
        processorReference: 'in_abroad',
      }),
    ])
    expect(sendReceiptNow).toHaveBeenCalledOnce()
  })
})

/**
 * Two sites on one Stripe account each get every event of the account.
 * This site marks what it makes at Stripe with `site: 'events'`; the other
 * marks its own with `site: 'main'`.
 */
describe('a Stripe account another site shares', () => {
  const THIS_SITE = { key: 'site', value: 'events' }
  const stripe = {
    paymentIntents: {
      retrieve: async (id: string) => ({
        id,
        latest_charge: {
          created: BEGAN,
          id: 'ch_shared',
          payment_method_details: { type: 'card' },
        },
      }),
    },
    subscriptions: {
      retrieve: async (id: string) => ({
        canceled_at: null,
        id,
        status: 'active',
      }),
    },
  }
  let rows: Row[]
  const dataOf = (collection: string) =>
    rows.filter((row) => row.collection === collection).map((row) => row.data)

  /** A request on this site, whose Stripe adapter carries its mark. */
  const requestOnThisSite = () => {
    const req = requestOver(rows)
    const config = req.payload.config as { custom: Record<string, unknown> }
    config.custom['pravaha.payment'] = {
      processors: [
        stripeAdapter({ secretKey: 'sk_test_fake', siteMark: THIS_SITE }),
      ],
    }
    return req
  }
  /** A paid session, marked as `site` says. */
  const markedSession = (
    site: null | string,
    metadata: Record<string, string> = { paymentType: 'donation' },
    mode = 'payment',
  ) => ({
    ...session('paid'),
    customer: 'cus_shared',
    metadata: { ...metadata, ...(site ? { site } : {}) },
    mode,
    subscription: 'sub_shared',
  })
  const completed = (object: unknown) =>
    donationStripeWebhooks['checkout.session.completed']!({
      event: { created: BEGAN, data: { object } },
      req: requestOnThisSite(),
      stripe,
    } as never)

  beforeEach(() => {
    rows = []
    vi.mocked(deliverEmail).mockReset()
    vi.mocked(sendReceiptNow).mockClear()
  })

  it('ignores a donation session another site made', async () => {
    await completed(markedSession('main'))
    expect(dataOf('donations')).toEqual([])
    expect(sendReceiptNow).not.toHaveBeenCalled()
  })

  it('ignores a donation beside a booking another site sold', async () => {
    await completed(
      markedSession('main', {
        bookingCollection: 'registrations',
        bookingId: '42',
        donationAmount: '1000',
        givenWith: 'A retreat',
      }),
    )
    expect(dataOf('donations')).toEqual([])
  })

  it('ignores a monthly donation another site began', async () => {
    await completed(markedSession('main', undefined, 'subscription'))
    expect(dataOf('recurring-donations')).toEqual([])
  })

  it('answers Stripe for a charge of a monthly donation another site began', async () => {
    const invoice = {
      amount_paid: 50_000,
      billing_reason: 'subscription_cycle',
      currency: 'usd',
      id: 'in_shared',
      parent: {
        subscription_details: {
          metadata: { paymentType: 'donation', site: 'main' },
          subscription: 'sub_shared',
        },
      },
    }
    await expect(
      donationStripeWebhooks['invoice.paid']!({
        event: { created: BEGAN, data: { object: invoice } },
        req: requestOnThisSite(),
        stripe,
      } as never),
    ).resolves.toBeUndefined()
    expect(rows).toEqual([])
  })

  it('tells nobody of a debit that failed on a donation another site took', async () => {
    await donationStripeWebhooks['checkout.session.async_payment_failed']!({
      event: { created: CLEARED, data: { object: markedSession('main') } },
      req: requestOnThisSite(),
    } as never)
    expect(rows).toEqual([])
    expect(deliverEmail).not.toHaveBeenCalled()
  })

  it('records its own session, and one with no mark, made before the mark was set', async () => {
    await completed(markedSession('events'))
    await completed({ ...markedSession(null), payment_intent: 'pi_2' })
    expect(dataOf('donations')).toHaveLength(2)
  })
})
