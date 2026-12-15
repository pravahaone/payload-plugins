import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

import { resolveEmailTheme } from '@pravahaone/payload-messaging/email'
import { deliverEmail } from '@pravahaone/payload-messaging/server'
import { registerRefunds } from '@pravahaone/payload-payment'
import { REFUND_STRIPE_WEBHOOKS } from '@pravahaone/payload-payment/stripe'
import { generatePublicId } from '@pravahaone/shared/payload'

import { sendReceiptEndpoint } from '../src/endpoints/send-receipt'
import { donationVerifyEndpoint } from '../src/endpoints/verify'
import { getNetAmount } from '../src/lib/standing-amount'
import {
  donationOptionsStore,
  resolveDonationOptions,
  type DonationOptions,
} from '../src/options'
import {
  computeAnnualLetterVerificationCode,
  computeDonationVerificationCode,
} from '../src/server/verification-code'
import { donationRefunds } from '../src/stripe/refunds'

/** The Stripe client the event is handled with, which the module reads an invoice through too. */
let stripe: unknown
vi.mock('@pravahaone/payload-payment/stripe', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-payment/stripe')>()),
  getStripeClient: () => stripe,
}))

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

/**
 * A donation's refunds and disputes, from Stripe's event to what a donor is
 * shown: the payment plugin's route and the donation's own registration
 * over a ledger that keeps what is written, then the receipt, the page that
 * verifies it and the year's letter read from the same rows.
 */

type Doc = Record<string, unknown> & { id: number }
type Where = Record<string, unknown>

const SECRET = 'a secret'
const DONOR = 7
const logged = vi.fn()

let tables: Record<string, Doc[]>
/** Whom the site has told of a failed or disputed payment; nobody unless a test names them. */
let notify: DonationOptions['notify'] | undefined
/** Stripe as the registration reads it: the invoice a payment paid, if any. */
let invoices: { list: () => Promise<{ data: { invoice: string }[] }> }
/** Stripe as the route reads it when an event is handled: each payment's refunds, and a dispute's status once it is past what an event carries. */
let refunds: Record<string, { amount: number; status: string }[]>
let disputeNow: string | undefined
let unreachable: boolean
/** A collection whose next write fails, once. */
let failing: string | undefined

type Test = {
  equals?: unknown
  exists?: boolean
  greater_than_equal?: string
  in?: unknown[]
  less_than?: string
}

const holds = (doc: Doc, where?: Where): boolean =>
  Object.entries(where ?? {}).every(([field, test]) => {
    if (field === 'and') return (test as Where[]).every((w) => holds(doc, w))
    const value = doc[field]
    const {
      equals,
      exists,
      greater_than_equal,
      in: among,
      less_than,
    } = test as Test
    return (
      (equals === undefined || String(value) === String(equals)) &&
      (exists === undefined || (value != null) === exists) &&
      (among === undefined ||
        among.some((one) => String(one) === String(value))) &&
      (greater_than_equal === undefined ||
        String(value) >= greater_than_equal) &&
      (less_than === undefined || String(value) < less_than)
    )
  })

/** A request over the ledger, by whoever keeps it. */
const request = (over: Record<string, unknown> = {}): PayloadRequest => {
  const config = {
    custom: {},
    routes: { admin: '/admin' },
    serverURL: 'https://site.example',
  }
  donationOptionsStore.remember(config as never, {
    ...resolveDonationOptions({
      access: { manageDonations: () => true, readDonations: () => true },
      notify,
    }),
    // No location plugin: the site's name is who receipts.
    places: false,
  })
  registerRefunds(config as never, donationRefunds)
  // A booking the donation `pi_shared` was made beside.
  registerRefunds(config as never, {
    find: async ({ paymentId }) =>
      paymentId === 'pi_shared'
        ? [
            {
              amount: 2000,
              collection: 'registrations',
              doc: 'b1',
              label: 'Booking',
            },
          ]
        : [],
    owner: 'test.bookings',
  })
  const getRows = (collection: string) => (tables[collection] ??= [])
  const byId = (collection: string, id: unknown) =>
    getRows(collection).find((doc) => String(doc.id) === String(id))
  return {
    payload: {
      collections: { users: { config: { flattenedFields: [] } } },
      config,
      count: async ({
        collection,
        where,
      }: {
        collection: string
        where?: Where
      }) => ({
        totalDocs: getRows(collection).filter((doc) => holds(doc, where))
          .length,
      }),
      create: async ({
        collection,
        data,
      }: {
        collection: string
        data: Doc
      }) => {
        if (collection === failing) {
          failing = undefined
          throw new Error('the write failed')
        }
        const doc = { ...data, id: getRows(collection).length + 1 }
        getRows(collection).push(doc)
        return doc
      },
      db: {
        beginTransaction: async () => 'tx',
        commitTransaction: async () => undefined,
        rollbackTransaction: async () => undefined,
        updateOne: async ({
          collection,
          where,
        }: {
          collection: string
          where: Where
        }) => getRows(collection).find((doc) => holds(doc, where)) ?? null,
      },
      find: async ({
        collection,
        where,
      }: {
        collection: string
        where?: Where
      }) => ({
        docs: getRows(collection).filter((doc) => holds(doc, where)),
      }),
      // A copy, as a read is: what is written later does not reach it.
      findByID: async ({
        collection,
        id,
      }: {
        collection: string
        id: unknown
      }) => {
        const doc = byId(collection, id)
        return doc ? { ...doc } : null
      },
      // The secret in use first, then one kept from before a rotation.
      encryptionKeyring: {
        all: [{ legacyKey: SECRET }, { legacyKey: 'a secret before' }],
      },
      logger: { error: logged },
      secret: SECRET,
      update: async ({
        collection,
        data,
        id,
      }: {
        collection: string
        data: Doc
        id: unknown
      }) => Object.assign(byId(collection, id)!, data),
    },
    ...over,
  } as unknown as PayloadRequest
}

const paidBy = (paymentIntent: string) =>
  paymentIntent === 'pi_shared' ? 3000 : 1000
const wentBack = (paymentIntent: string) =>
  (refunds[paymentIntent] ??= [])
    .filter(({ status }) => status === 'succeeded')
    .reduce((sum, { amount }) => sum + amount, 0)

const deliver = (
  type: string,
  object: Record<string, unknown>,
  previous?: Record<string, unknown>,
) => {
  stripe = {
    charges: {
      retrieve: async (id: string) => {
        if (unreachable) throw new Error('Stripe is unreachable')
        const paymentIntent = id.slice('ch_'.length)
        const paid = paidBy(paymentIntent)
        return {
          amount: paid,
          amount_refunded: wentBack(paymentIntent),
          refunded: wentBack(paymentIntent) === paid,
          refunds: { data: refunds[paymentIntent], has_more: false },
        }
      },
    },
    disputes: {
      retrieve: async () => {
        if (unreachable) throw new Error('Stripe is unreachable')
        return { ...object, status: disputeNow ?? object.status }
      },
    },
    invoicePayments: invoices,
  }
  return REFUND_STRIPE_WEBHOOKS[type]!({
    event: {
      created: 1790870400,
      data: { object, ...(previous ? { previous_attributes: previous } : {}) },
      type,
    } as never,
    req: request(),
    stripe: stripe as never,
  })
}

/** `charge.refunded` for a payment of $10.00, as sent when `so` had gone back. */
const chargeRefunded = (so: number, paymentIntent = 'pi_1') =>
  deliver('charge.refunded', {
    amount: paidBy(paymentIntent),
    amount_refunded: so,
    currency: 'usd',
    id: `ch_${paymentIntent}`,
    payment_intent: paymentIntent,
    refunded: so === paidBy(paymentIntent),
  })

/** A refund that brings what went back to `so`, and its event; the event alone where Stripe already holds as much. */
const refunded = (so: number, paymentIntent = 'pi_1') => {
  const more = so - wentBack(paymentIntent)
  if (more > 0)
    refunds[paymentIntent]!.push({ amount: more, status: 'succeeded' })
  return chargeRefunded(so, paymentIntent)
}

/** A refund of `amount` fails at Stripe, and its event. */
const failed = (amount: number, paymentIntent = 'pi_1') => {
  const refund = (refunds[paymentIntent] ??= []).find(
    (one) => one.amount === amount && one.status === 'succeeded',
  )
  if (refund) refund.status = 'failed'
  return deliver('refund.failed', {
    amount,
    charge: `ch_${paymentIntent}`,
    currency: 'usd',
    id: `re_${amount}`,
    payment_intent: paymentIntent,
  })
}

const dispute = (
  type: string,
  status: string,
  paymentIntent = 'pi_1',
  due = 1791734400,
) =>
  deliver(`charge.dispute.${type}`, {
    amount: 1000,
    currency: 'usd',
    evidence_details: { due_by: due },
    id: 'dp_1',
    payment_intent: paymentIntent,
    reason: 'fraudulent',
    status,
  })

/** The donation as the ledger holds it now. */
const donation = (id = 1) => tables.donations!.find((doc) => doc.id === id)!
const held = (id = 1) => {
  const { refundedAmount, status } = donation(id)
  return { refundedAmount: refundedAmount ?? null, status }
}

const verify = async (code: string) =>
  (await (
    await donationVerifyEndpoint.handler(
      request({ searchParams: new URLSearchParams({ code }) }),
    )
  ).json()) as Record<string, unknown>
const receiptCode = () => computeDonationVerificationCode(SECRET, '1')
const letterCode = () =>
  computeAnnualLetterVerificationCode(SECRET, String(DONOR), 2026)

/** What the page is answered for a receipt that was issued and no longer stands: whose, and nothing of the donation. */
const WITHDRAWN = {
  legalName: 'Example Organization',
  type: 'donation',
  valid: false,
  withdrawn: true,
}

const sendReceipt = (id: number) =>
  sendReceiptEndpoint.handler(request({ routeParams: { id: String(id) } }))

/** The refusal to receipt a donation that no longer stands. */
const NOT_COMPLETED = {
  message: 'This donation was not completed.',
  status: 422,
}

const mails = () =>
  vi.mocked(deliverEmail).mock.calls.map(([, message]) => message)

beforeEach(() => {
  vi.mocked(deliverEmail).mockReset()
  logged.mockReset()
  notify = undefined
  invoices = { list: async () => ({ data: [] }) }
  refunds = {}
  disputeNow = undefined
  unreachable = false
  failing = undefined
  tables = {
    donations: [
      {
        amount: 1000,
        currency: 'usd',
        donatedAt: '2026-06-01T12:00:00.000Z',
        donor: DONOR,
        email: 'donor@example.org',
        id: 1,
        name: 'A Donor',
        processorReference: 'pi_1',
        publicId: generatePublicId('1'),
        receiptSent: true,
        status: 'completed',
      },
      {
        amount: 1000,
        currency: 'usd',
        donatedAt: '2026-06-02T12:00:00.000Z',
        donor: DONOR,
        email: 'donor@example.org',
        givenWith: 'a registration',
        id: 2,
        name: 'A Donor',
        processorReference: 'pi_shared',
        receiptSent: true,
        status: 'completed',
      },
    ],
    users: [{ email: 'donor@example.org', id: DONOR, name: 'A Donor' }],
  }
})

/** Every order a set of events can be handled in. */
const orders = <T>(events: T[]): T[][] =>
  events.length < 2
    ? [events]
    : events.flatMap((event, at) =>
        orders(events.filter((_, other) => other !== at)).map((rest) => [
          event,
          ...rest,
        ]),
      )

describe('what stands of a donation', () => {
  it('is what was charged less what went back, and never less than nothing', () => {
    expect(getNetAmount({ amount: 1000 })).toBe(1000)
    expect(getNetAmount({ amount: 1000, refundedAmount: 200 })).toBe(800)
    expect(getNetAmount({ amount: 1000, refundedAmount: 1200 })).toBe(0)
  })
})

describe('a refund of a donation paid alone', () => {
  it('records a part beside what was charged, tells the donor once, and the receipt and the letter follow', async () => {
    await refunded(200)
    await refunded(200)
    expect(donation()).toMatchObject({
      amount: 1000,
      refundedAmount: 200,
      status: 'completed',
    })
    expect(mails()).toHaveLength(1)
    expect(mails()[0]).toMatchObject({
      subject: 'Part of your donation to Example Organization was refunded',
      to: 'donor@example.org',
    })
    expect(mails()[0]!.text).toMatch(/\$2\.00 of your donation of \$10\.00/)
    expect(mails()[0]!.text).toMatch(/now stands at \$8\.00/)
    expect(tables['incoming-payments']).toMatchObject([
      {
        amount: 200,
        memo: expect.stringMatching(/recorded on: Donation of \$10\.00\. Set/),
      },
    ])

    expect(await verify(receiptCode())).toMatchObject({
      amount: '$8.00',
      valid: true,
    })
    expect(await verify(letterCode())).toMatchObject({
      donationCount: 2,
      totals: [{ amount: '$18.00', currency: 'usd' }],
      valid: true,
    })
    vi.mocked(deliverEmail).mockReset()
    expect((await sendReceipt(1)).status).toBe(200)
    expect(mails()[0]!.text).toMatch(/donation of \$8\.00/)
  })

  it('marks it refunded when a second part completes the first, and its receipt answers as withdrawn', async () => {
    await refunded(200)
    await refunded(1000)
    await refunded(1000)
    expect(held()).toEqual({ refundedAmount: 1000, status: 'refunded' })
    expect(mails().map(({ subject }) => subject)).toEqual([
      'Part of your donation to Example Organization was refunded',
      'Your donation to Example Organization was refunded',
    ])
    expect(await verify(receiptCode())).toEqual(WITHDRAWN)
    expect(await verify(letterCode())).toMatchObject({
      donationCount: 1,
      totals: [{ amount: '$10.00', currency: 'usd' }],
    })
  })

  it('holds what Stripe counts when a part’s event arrives after a later one’s', async () => {
    await refunded(500)
    await chargeRefunded(200)
    expect(held()).toEqual({ refundedAmount: 500, status: 'completed' })
  })

  it('counts a failed refund of two parts no more, once', async () => {
    await refunded(200)
    await refunded(1000)
    await failed(800)
    await failed(800)
    expect(held()).toEqual({ refundedAmount: 200, status: 'completed' })
    expect(await verify(receiptCode())).toMatchObject({
      amount: '$8.00',
      valid: true,
    })
    expect(tables['incoming-payments']).toHaveLength(2)
    expect(tables['incoming-payments']!.at(-1)!.memo).toMatch(
      /\$8\.00 failed.*no longer counts as gone back on: Donation of \$10\.00/,
    )
  })

  it('stays as Stripe holds it when a refund’s event comes again after the refund failed, and tells the donor nothing more', async () => {
    await refunded(1000)
    await failed(1000)
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
    vi.mocked(deliverEmail).mockReset()
    await chargeRefunded(1000)
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })

    await refunded(300)
    await failed(300)
    await chargeRefunded(300)
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
    expect(mails().map(({ subject }) => subject)).toEqual([
      'Part of your donation to Example Organization was refunded',
    ])
  })

  it('is left as it was where Stripe cannot be read, and the event is thrown back', async () => {
    unreachable = true
    await expect(chargeRefunded(1000)).rejects.toThrow('Stripe is unreachable')
    await expect(failed(1000)).rejects.toThrow('Stripe is unreachable')
    await expect(dispute('created', 'needs_response')).rejects.toThrow(
      'Stripe is unreachable',
    )
    expect(held()).toEqual({ refundedAmount: null, status: 'completed' })
    // The inbox may be read for what a person recorded; nothing is written.
    expect(tables['incoming-payments'] ?? []).toEqual([])
    expect(deliverEmail).not.toHaveBeenCalled()
  })

  it('is refused a receipt once refunded, and sends none', async () => {
    await refunded(1000)
    vi.mocked(deliverEmail).mockReset()
    await expect(sendReceipt(1)).rejects.toMatchObject(NOT_COMPLETED)
    expect(deliverEmail).not.toHaveBeenCalled()
  })

  it('is found by its invoice for a month of a recurring donation, and not dropped when Stripe cannot say', async () => {
    donation().processorReference = 'in_1'
    invoices = { list: async () => ({ data: [{ invoice: 'in_1' }] }) }
    await refunded(200)
    expect(held()).toEqual({ refundedAmount: 200, status: 'completed' })

    invoices = {
      list: async () => {
        throw new Error('Stripe is unreachable')
      },
    }
    await expect(refunded(400)).rejects.toThrow('Stripe is unreachable')
  })
})

describe('a dispute of a donation paid alone', () => {
  it('takes the donation off its receipt and the letter while the bank holds the money, and mails nobody', async () => {
    await dispute('created', 'needs_response')
    await dispute('funds_withdrawn', 'needs_response')
    expect(held()).toEqual({ refundedAmount: 0, status: 'disputed' })
    expect(deliverEmail).not.toHaveBeenCalled()
    expect(tables['incoming-payments']).toHaveLength(1)
    expect(await verify(receiptCode())).toEqual(WITHDRAWN)
    expect(await verify(letterCode())).toMatchObject({ donationCount: 1 })
    await expect(sendReceipt(1)).rejects.toMatchObject(NOT_COMPLETED)
  })

  it('puts it back when the dispute is won, at what stood before', async () => {
    await refunded(200)
    await dispute('created', 'needs_response')
    await dispute('closed', 'won')
    await dispute('funds_reinstated', 'won')
    expect(held()).toEqual({ refundedAmount: 200, status: 'completed' })
    expect(await verify(receiptCode())).toMatchObject({
      amount: '$8.00',
      valid: true,
    })
  })

  it('keeps it disputed when the dispute is lost, and through a refund failing meanwhile', async () => {
    await refunded(200)
    await dispute('created', 'needs_response')
    await failed(200)
    await dispute('closed', 'lost')
    await dispute('funds_reinstated', 'lost')
    expect(held()).toEqual({ refundedAmount: 0, status: 'disputed' })
    expect(await verify(receiptCode())).toEqual(WITHDRAWN)
  })

  it('keeps a donation refunded in full refunded when its dispute is won', async () => {
    Object.assign(donation(), { status: 'refunded' })
    await dispute('created', 'needs_response')
    expect(held()).toEqual({ refundedAmount: 1000, status: 'disputed' })
    await dispute('closed', 'won')
    expect(held()).toEqual({ refundedAmount: 1000, status: 'refunded' })
  })

  it('ends as Stripe holds the dispute, in whatever order its events are handled', async () => {
    const opened = [
      ['created', 'needs_response'],
      ['funds_withdrawn', 'needs_response'],
    ] as const
    for (const { ends, events, status } of [
      { ends: 'needs_response', events: [...opened], status: 'disputed' },
      {
        ends: 'won',
        events: [
          ...opened,
          ['closed', 'won'],
          ['funds_reinstated', 'won'],
        ] as const,
        status: 'completed',
      },
      {
        ends: 'lost',
        events: [...opened, ['closed', 'lost']] as const,
        status: 'disputed',
      },
      // Lost, and won late.
      {
        ends: 'won',
        events: [
          ...opened,
          ['closed', 'lost'],
          ['funds_reinstated', 'won'],
        ] as const,
        status: 'completed',
      },
    ]) {
      for (const order of orders([...events])) {
        Object.assign(donation(), { refundedAmount: 200, status: 'completed' })
        disputeNow = ends
        for (const [type, sent] of order) await dispute(type, sent)
        expect(held()).toEqual({ refundedAmount: 200, status })
      }
    }
  })

  it('stays won when the dispute’s opening is handled after, and is won back late from lost', async () => {
    await dispute('closed', 'lost')
    expect(held()).toEqual({ refundedAmount: 0, status: 'disputed' })
    disputeNow = 'won'
    await dispute('funds_reinstated', 'won')
    await dispute('created', 'needs_response')
    await dispute('funds_withdrawn', 'needs_response')
    await dispute('closed', 'lost')
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
    expect(
      tables['incoming-payments']!.map(({ sourceKey }) => sourceKey),
    ).toEqual(['dp_1:lost', 'dp_1:won'])
  })

  it('changes nothing for an inquiry', async () => {
    await dispute('created', 'warning_needs_response')
    await dispute('closed', 'warning_closed')
    expect(held()).toEqual({ refundedAmount: null, status: 'completed' })
    expect(tables['incoming-payments']).toMatchObject([
      { memo: expect.stringMatching(/an inquiry, which takes no money/) },
    ])
  })
})

describe('a receipt whose donation no longer stands', () => {
  it('is told apart from a code nobody issued, and from a donation that never completed', async () => {
    const unknown = computeDonationVerificationCode('another secret', '1')
    await expect(verify(unknown)).rejects.toMatchObject({
      message: 'That donation no longer exists.',
      status: 404,
    })
    Object.assign(donation(), { status: 'failed' })
    await expect(verify(receiptCode())).rejects.toMatchObject({
      message: 'That donation was not completed.',
      status: 404,
    })
  })
})

describe('a receipt sent by staff', () => {
  it('is refused for a donation that does not exist', async () => {
    await expect(sendReceipt(99)).rejects.toMatchObject({
      message: 'Donation not found.',
      status: 404,
    })
  })

  it('fails with the database rather than saying the donation is not there', async () => {
    const req = request({ routeParams: { id: '1' } })
    const fault = new Error('the connection was lost')
    req.payload.findByID = async () => {
      throw fault
    }
    await expect(sendReceiptEndpoint.handler(req)).rejects.toBe(fault)
  })
})

describe('a code issued before the secret was rotated', () => {
  it('still verifies a receipt and a letter', async () => {
    expect(
      await verify(computeDonationVerificationCode('a secret before', '1')),
    ).toMatchObject({ valid: true })
    expect(
      await verify(
        computeAnnualLetterVerificationCode(
          'a secret before',
          String(DONOR),
          2026,
        ),
      ),
    ).toMatchObject({ valid: true })
  })
})

describe('the staff told of a dispute', () => {
  const STAFF = ['ledger@example.org', 'giving@example.org']
  const subjects = () => mails().map(({ subject }) => subject)

  beforeEach(() => {
    // Named twice, and once as nothing: each is written to once.
    notify = { failedPayments: () => [...STAFF, STAFF[0]!, ''] }
  })

  it('are mailed once when it opens, with what a person needs, and the donor is not', async () => {
    await dispute('created', 'needs_response')
    await dispute('created', 'needs_response')
    await dispute('funds_withdrawn', 'needs_response')
    expect(mails().map(({ to }) => to)).toEqual(STAFF)
    expect(subjects()[0]).toBe(
      'A donation is disputed: $10.00 of $10.00 (dp_1)',
    )
    const { text } = mails()[0]!
    for (const said of [
      /disputed \$10\.00 of a donation of \$10\.00/,
      /A Donor/,
      /donor@example\.org/,
      /\$10\.00 \(fraudulent\)/,
      /Donated\s+June 1, 2026/,
      /Response due\s+October 11, 2026/,
      /Receipt sent\s+Yes/,
      /dp_1/,
      /marked the donation disputed: while the dispute is open it is off/,
      /whether to write is your decision/,
      /may not be the cardholder's/,
      /https:\/\/site\.example\/admin\/collections\/incoming-payments\/1/,
    ]) {
      expect(text).toMatch(said)
    }
    expect(text).not.toMatch(/given with/)
  })

  it('are mailed once when it is won, and once when it is lost', async () => {
    await dispute('created', 'needs_response')
    vi.mocked(deliverEmail).mockReset()
    await dispute('closed', 'lost')
    await dispute('funds_reinstated', 'lost')
    expect(subjects()).toEqual(
      STAFF.map(() => "A donation's dispute was lost: $10.00 of $10.00 (dp_1)"),
    )
    expect(mails()[0]!.text).toMatch(/stays with the donor's bank/)
    expect(mails()[0]!.text).toMatch(/stays marked disputed/)
    expect(mails()[0]!.text).not.toMatch(/Response due/)

    // A lost dispute that turns into a win is another step.
    vi.mocked(deliverEmail).mockReset()
    await dispute('funds_reinstated', 'won')
    await dispute('closed', 'won')
    expect(subjects()).toEqual(
      STAFF.map(() => "A donation's dispute was won: $10.00 of $10.00 (dp_1)"),
    )
    expect(mails()[0]!.text).toMatch(/back with the organization/)
    expect(mails()[0]!.text).toMatch(/is not marked disputed on the site/)
  })

  it('are told what stands of the donation when a win is handled again after its row could not be written', async () => {
    await dispute('created', 'needs_response')
    vi.mocked(deliverEmail).mockReset()
    failing = 'incoming-payments'
    await expect(dispute('closed', 'won')).rejects.toThrow('the write failed')
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
    expect(deliverEmail).not.toHaveBeenCalled()

    await dispute('closed', 'won')
    expect(tables['incoming-payments']!.at(-1)!.memo).toMatch(
      /was won.*Not marked disputed, and standing as before the dispute: Donation of \$10\.00\. Set/,
    )
    expect(mails()).toHaveLength(STAFF.length)
    expect(mails()[0]!.text).toMatch(/is not marked disputed on the site/)
  })

  it('are not mailed for an inquiry, and are given no day to respond by where Stripe gives none', async () => {
    await dispute('created', 'warning_needs_response')
    await dispute('closed', 'warning_closed')
    expect(deliverEmail).not.toHaveBeenCalled()

    await dispute('funds_withdrawn', 'needs_response', 'pi_1', 0)
    expect(mails()).toHaveLength(STAFF.length)
    expect(mails()[0]!.text).not.toMatch(/Response due/)
  })

  it('are mailed of a donation that shared its payment as of one paid alone, and that what it was given with is theirs', async () => {
    await dispute('created', 'needs_response', 'pi_shared')
    expect(mails()).toHaveLength(STAFF.length)
    const { text } = mails()[0]!
    expect(text).toMatch(/marked the donation disputed/)
    expect(text).toMatch(
      /given with a registration, on the one payment\.\s+The site changed nothing there/,
    )
  })

  it('leave Stripe answered and the donation marked where the notice does not go', async () => {
    vi.mocked(deliverEmail).mockRejectedValue(new Error('no mailer'))
    await dispute('created', 'needs_response')
    expect(logged).toHaveBeenCalledTimes(STAFF.length)

    notify = {
      failedPayments: () => {
        throw new Error('no roles')
      },
    }
    await dispute('closed', 'won')
    expect(logged).toHaveBeenLastCalledWith(
      expect.objectContaining({
        msg: 'donation dispute: the notice to staff of a dispute was not sent.',
      }),
    )
    expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
    expect(tables['incoming-payments']).toHaveLength(2)
  })
})

describe('a donation won back after the year has turned', () => {
  it('counts toward the year it was made, and no other', async () => {
    Object.assign(donation(), { donatedAt: '2026-12-30T12:00:00.000Z' })
    await dispute('created', 'needs_response')
    expect(await verify(letterCode())).toMatchObject({
      donationCount: 1,
      totals: [{ amount: '$10.00', currency: 'usd' }],
    })

    vi.useFakeTimers({ now: Date.UTC(2027, 1, 10), toFake: ['Date'] })
    try {
      await dispute('closed', 'won')
      expect(held()).toEqual({ refundedAmount: 0, status: 'completed' })
      expect(await verify(letterCode())).toMatchObject({
        donationCount: 2,
        totals: [{ amount: '$20.00', currency: 'usd' }],
        year: 2026,
      })
      await expect(
        verify(
          computeAnnualLetterVerificationCode(SECRET, String(DONOR), 2027),
        ),
      ).rejects.toMatchObject({ status: 404 })
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a donation that shares its payment with a booking', () => {
  const rows = () =>
    tables['incoming-payments']!.map(({ memo }) => memo as string)

  it('is marked disputed by a dispute of the payment as one paid alone is, and put back when it is won', async () => {
    await dispute('created', 'needs_response', 'pi_shared')
    await dispute('funds_withdrawn', 'needs_response', 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: 0, status: 'disputed' })
    expect(held()).toEqual({ refundedAmount: null, status: 'completed' })
    await dispute('closed', 'lost', 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: 0, status: 'disputed' })
    await dispute('funds_reinstated', 'won', 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: 0, status: 'completed' })
    expect(deliverEmail).not.toHaveBeenCalled()
    expect(rows()).toEqual([
      expect.stringMatching(
        /Marked disputed.*: Donation of \$10\.00, given with a registration\. Nothing else was changed here/,
      ),
      expect.stringMatching(/Still marked disputed.*Nothing else was changed/),
      expect.stringMatching(/Not marked disputed.*Nothing else was changed/),
    ])
  })

  it('is marked refunded by the whole payment refunded, at its own amount, and its donor told once', async () => {
    await refunded(3000, 'pi_shared')
    await refunded(3000, 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: 1000, status: 'refunded' })
    expect(mails().map(({ subject }) => subject)).toEqual([
      'Your donation to Example Organization was refunded',
    ])
    expect(rows()).toEqual([
      expect.stringMatching(
        /whole payment of \$30\.00.*recorded on: Donation of \$10\.00, given with a registration\. Nothing else was changed here/,
      ),
    ])

    // The refund fails: none of the payment went back, so none of the donation.
    await failed(3000, 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: 0, status: 'completed' })
  })

  it('is left to a person by a part of the payment refunded, and by that part failing', async () => {
    await refunded(500, 'pi_shared')
    await refunded(1200, 'pi_shared')
    await failed(700, 'pi_shared')
    expect(held(2)).toEqual({ refundedAmount: null, status: 'completed' })
    expect(deliverEmail).not.toHaveBeenCalled()
    expect(rows()).toEqual([
      expect.stringMatching(/Nothing was changed here: decide what stands/),
      expect.stringMatching(/Nothing was changed here: decide what stands/),
      expect.stringMatching(/Nothing was changed here: decide what stands/),
    ])
  })

  it('counts for what a person enters as refunded', async () => {
    Object.assign(donation(2), { refundedAmount: 400 })
    expect(await verify(letterCode())).toMatchObject({
      totals: [{ amount: '$16.00', currency: 'usd' }],
    })
  })
})
