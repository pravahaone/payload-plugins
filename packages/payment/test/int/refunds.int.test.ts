import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import {
  allocateIncomingPayment,
  applyRefundsAndDisputes,
  getPaymentOptions,
  recordIncomingPayments,
  registerAllocationTargets,
  registerRefunds,
  suggestAllocations,
  type AllocationTarget,
  type IncomingPaymentRow,
  type RefundableRecord,
} from '../../src'
import { setIncomingPaymentAside } from '../../src/inbox/inbox'
import { REFUND_STRIPE_WEBHOOKS, getStripeWebhooks } from '../../src/stripe'

/**
 * Refunds of the modules' Stripe payments, under
 * Pravaha alone, with stand-ins for two modules: one that marks its own
 * records on a refund, one that leaves every refund to a person.
 * What is marked, what is raised in the inbox, what a failed refund
 * leaves counted, and that a refund row is never allocated.
 */

let payload: Payload
let admin: { id: string }

/** What the stand-ins hold, by payment intent, and what they were asked to do. */
const held = new Map<string, RefundableRecord[]>()
const marked: string[] = []
const counted: string[] = []

const donations = (paymentIntent: string) =>
  (held.get(paymentIntent) ?? []).filter((r) => r.collection === 'donations')
const bookings = (paymentIntent: string) =>
  (held.get(paymentIntent) ?? []).filter((r) => r.collection === 'bookings')

/** A charge, refunded in one refund that went through unless its `refunds` say otherwise. */
const charge = ({ amount_refunded = 2500, ...fields }) => ({
  amount: 2500,
  amount_captured: 2500,
  amount_refunded,
  billing_details: { email: 'Payer@Example.org', name: 'Pat Payer' },
  currency: 'usd',
  id: 'ch_test',
  object: 'charge',
  payment_intent: 'pi_test',
  payment_method_details: { type: 'card' },
  refunded: true,
  refunds: {
    data: [{ amount: amount_refunded, status: 'succeeded' }],
    has_more: false,
  },
  ...fields,
})

/** What Stripe lists as the invoice a payment paid, where a test says it paid one. */
let invoices: Record<string, unknown>[] = []

/** Stripe is read for the charge or the dispute as it stands: `now`, else what the event carries. */
const deliver = async (
  type: string,
  object: Record<string, unknown>,
  previous?: Record<string, unknown>,
  now = object,
) =>
  REFUND_STRIPE_WEBHOOKS[type]!({
    event: {
      created: 1790870400,
      data: { object, ...(previous ? { previous_attributes: previous } : {}) },
      type,
    } as never,
    req: await createPayloadRequest({ payload }),
    stripe: {
      charges: { retrieve: async () => now },
      disputes: { retrieve: async () => now },
      invoicePayments: {
        list: async () => ({
          data: invoices.map((invoice) => ({ invoice })),
        }),
      },
    } as never,
  })

const rows = async () =>
  (
    await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      sort: 'createdAt',
    })
  ).docs as unknown as (IncomingPaymentRow & {
    kind: string
    reverses: { collection: string; doc: string }[]
    status: string
  })[]

beforeAll(async () => {
  payload = await getPayload({ config })
  registerRefunds(payload.config as never, {
    find: async ({ paymentId }) => donations(paymentId),
    markRefunded: async ({ record }) => {
      marked.push(record.doc)
    },
    markPartRefunded: async ({ record, refunded }) => {
      counted.push(`${record.doc} ${refunded}`)
    },
    owner: 'test.donations',
  })
  registerRefunds(payload.config as never, {
    find: async ({ paymentId }) => bookings(paymentId),
    owner: 'test.bookings',
  })
  registerAllocationTargets(payload.config as never, [byHand])
  await payload.delete({
    collection: 'users',
    where: { email: { like: 'refunds-' } },
    overrideAccess: true,
  })
  admin = (await payload.create({
    collection: 'users',
    data: {
      email: `refunds-admin${STAFF_DOMAIN}`,
      password: 'refunds-password-1',
    },
    overrideAccess: true,
  })) as { id: string }
})

beforeEach(async () => {
  held.clear()
  invoices = []
  marked.length = 0
  counted.length = 0
  await payload.delete({
    collection: 'incoming-payments',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** A target that records a donation a person placed from the inbox, keeping no processor reference, as a module's would. */
const byHand: AllocationTarget = {
  allocate: async () => ({ collection: 'donations', doc: 'by-hand-1' }),
  allowed: () => true,
  key: 'test.by-hand',
  label: 'Donation',
  standing: async () => 'its receipt sent',
  suggest: async () => [],
}

const donation = (doc: string, amount = 2500): RefundableRecord => ({
  amount,
  collection: 'donations',
  doc,
  label: `Donation ${doc}`,
})
const booking = (doc: string, amount: number): RefundableRecord => ({
  amount,
  collection: 'bookings',
  doc,
  label: `Booking ${doc}`,
})

describe('a refund of a module’s Stripe payment', () => {
  it('is read by the payment module on the one route, for every module, as a dispute is', () => {
    for (const type of [
      'charge.dispute.closed',
      'charge.dispute.created',
      'charge.dispute.funds_reinstated',
      'charge.dispute.funds_withdrawn',
      'charge.refunded',
      'refund.failed',
    ]) {
      const owners = getStripeWebhooks(payload)
        .filter(({ handlers }) => handlers[type])
        .map(({ owner }) => owner)
      expect(owners).toContain('payment')
    }
  })

  it('marks the one record a whole refund returns, where its module marks its own, and raises nothing', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.refunded', charge({}))
    expect(marked).toEqual(['g1'])
    expect(await rows()).toEqual([])
  })

  it('raises a part refunded for a person, naming what the payment paid for, once', async () => {
    held.set('pi_test', [donation('g1')])
    const part = charge({ amount_refunded: 1000, refunded: false })
    await deliver('charge.refunded', part, { amount_refunded: 0 })
    await deliver('charge.refunded', part, { amount_refunded: 0 })
    expect(marked).toEqual([])
    expect(counted).toEqual(['g1 1000', 'g1 1000'])
    const [raised, ...more] = await rows()
    expect(more).toEqual([])
    expect(raised).toMatchObject({
      amount: 1000,
      kind: 'refund',
      method: 'card',
      reference: 'pi_test',
      source: 'stripe',
      status: 'unmatched',
    })
    expect(raised!.payer?.email).toBe('payer@example.org')
    expect(raised!.reverses).toMatchObject([
      { collection: 'donations', doc: 'g1' },
    ])
    expect(raised!.memo).toMatch(/\$10\.00 of a payment of \$25\.00/)

    // The rest refunded later is its own row: the whole is now returned,
    // and a part was already with a person.
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 2500, refunded: true }),
      { amount_refunded: 1000 },
    )
    expect(marked).toEqual(['g1'])
  })

  it('marks the donation of a payment a booking shared by the whole of it refunded, and raises it for the booking, as a booking’s own', async () => {
    held.set('pi_test', [booking('b1', 2000), donation('g1', 500)])
    await deliver('charge.refunded', charge({}))
    held.set('pi_stay', [booking('b2', 2500)])
    await deliver(
      'charge.refunded',
      charge({ id: 'ch_stay', payment_intent: 'pi_stay' }),
    )
    expect(marked).toEqual(['g1'])
    const raised = await rows()
    // In the order the modules registered.
    expect(raised.map((row) => row.reverses.map((r) => r.doc))).toEqual([
      ['g1', 'b1'],
      ['b2'],
    ])
    expect(raised[0]!.memo).toMatch(
      /whole payment of \$25\.00.*recorded on: Donation g1\. Nothing else was changed here/,
    )
    expect(raised[1]!.memo).toMatch(/Nothing was changed here/)
  })

  it('leaves a part of a payment two records shared to a person', async () => {
    held.set('pi_test', [booking('b1', 2000), donation('g1', 500)])
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 500, refunded: false }),
    )
    expect([marked, counted]).toEqual([[], []])
    expect((await rows())[0]!.memo).toMatch(/Nothing was changed here/)
  })

  it('leaves a payment no module recognizes alone', async () => {
    await deliver('charge.refunded', charge({ payment_intent: 'pi_other' }))
    expect(await rows()).toEqual([])
  })

  it('counts a refund that failed no more, as Stripe holds the charge, and raises the failure either way', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver(
      'refund.failed',
      {
        amount: 2500,
        charge: 'ch_test',
        currency: 'usd',
        failure_reason: 'expired_or_canceled_card',
        id: 're_test',
        object: 'refund',
        payment_intent: 'pi_test',
      },
      undefined,
      charge({
        amount_refunded: 0,
        refunded: false,
        refunds: {
          data: [{ amount: 2500, status: 'failed' }],
          has_more: false,
        },
      }),
    )
    expect(counted).toEqual(['g1 0'])
    const [raised] = await rows()
    expect(raised).toMatchObject({ amount: 2500, kind: 'refund' })
    expect(raised!.memo).toMatch(/failed \(expired_or_canceled_card\)/)
    expect(raised!.memo).toMatch(
      /no longer counts as gone back on: Donation g1/,
    )
  })

  it('raises a disputed payment for a person, marking nothing, once', async () => {
    held.set('pi_test', [donation('g1')])
    const dispute = {
      amount: 2500,
      charge: 'ch_test',
      currency: 'usd',
      evidence_details: { due_by: 1791734400 },
      id: 'dp_test',
      object: 'dispute',
      payment_intent: 'pi_test',
      payment_method_details: { type: 'card' },
      reason: 'product_not_received',
      status: 'needs_response',
    }
    await deliver('charge.dispute.created', dispute)
    await deliver('charge.dispute.created', dispute)
    expect(marked).toEqual([])
    const [raised, ...more] = await rows()
    expect(more).toEqual([])
    expect(raised).toMatchObject({
      amount: 2500,
      kind: 'refund',
      method: 'card',
      reference: 'pi_test',
      status: 'unmatched',
    })
    expect(raised!.reverses).toMatchObject([
      { collection: 'donations', doc: 'g1' },
    ])
    expect(raised!.memo).toMatch(
      /disputed \$25\.00 of a payment \(product not received\).*by October 11, 2026 at 4:00\sPM UTC\./,
    )
  })
})

describe('a refund or dispute that came before the payment was recorded', () => {
  /** Stripe, read for the payment as it stands now, through the site's adapter. */
  const withStripe = async (
    now: Record<string, unknown>,
    disputes: Record<string, unknown>[],
    work: () => Promise<void>,
  ) => {
    const adapter = getPaymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () =>
      ({
        charges: { retrieve: async () => now },
        disputes: { list: async () => ({ data: disputes }) },
        paymentIntents: { retrieve: async () => ({ latest_charge: now }) },
      }) as never
    try {
      await work()
    } finally {
      adapter.client = client
    }
  }
  const apply = async () =>
    applyRefundsAndDisputes({
      paymentId: 'pi_test',
      processor: 'stripe',
      req: await createPayloadRequest({ payload }),
    })

  it('marks the record the whole refund returns, as the refund’s own event would have', async () => {
    held.set('pi_test', [donation('g1')])
    await withStripe(charge({}), [], apply)
    expect(marked).toEqual(['g1'])
    expect(await rows()).toEqual([])
  })

  it('raises a part refunded and a dispute once, however often it runs', async () => {
    held.set('pi_test', [booking('b1', 2500)])
    const dispute = {
      amount: 2500,
      charge: 'ch_test',
      currency: 'usd',
      id: 'dp_late',
      object: 'dispute',
      payment_intent: 'pi_test',
      payment_method_details: { type: 'card' },
      reason: 'fraudulent',
      status: 'needs_response',
    }
    const now = charge({
      amount_refunded: 1000,
      disputed: true,
      refunded: false,
    })
    await withStripe(now, [dispute], apply)
    await withStripe(now, [dispute], apply)
    expect((await rows()).map((row) => row.sourceKey)).toEqual([
      'ch_test:1000',
      'dp_late:created',
    ])
  })

  it('changes nothing for a payment nothing went back of', async () => {
    held.set('pi_test', [donation('g1')])
    await withStripe(charge({ amount_refunded: 0, refunded: false }), [], apply)
    expect([marked, counted, await rows()]).toEqual([[], [], []])
  })
})

describe('a Stripe payment a person placed from the inbox', () => {
  /** A Stripe payment no module could record, raised and then allocated by a person. */
  const placed = async (reference: string, amount = 2500) => {
    const {
      created: [id],
    } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount,
          currency: 'usd',
          key: `${reference}:no-donor`,
          method: 'other',
          receivedAt: '2026-09-01T00:00:00.000Z',
          reference,
        },
      ],
      source: 'stripe',
    })
    await allocateIncomingPayment({
      id: id!,
      parts: [{ amount, kind: 'create', target: 'test.by-hand' }],
      payload,
      req: await createPayloadRequest({ payload, user: admin as never }),
    })
  }
  const raised = async () =>
    (await rows()).filter((row) => row.kind === 'refund')

  it('raises a refund of it for a person, naming what it was placed on', async () => {
    await placed('pi_test')
    await deliver('charge.refunded', charge({}))
    const [row, ...more] = await raised()
    expect(more).toEqual([])
    expect(row).toMatchObject({ amount: 2500, reference: 'pi_test' })
    expect(row!.reverses).toMatchObject([
      { collection: 'donations', doc: 'by-hand-1' },
    ])
    expect(row!.memo).toMatch(
      /It paid for: Donation by-hand-1, its receipt sent \(\$25\.00\)\. Nothing was changed here/,
    )
  })

  it('names the rest a person placed beside the record a module keeps', async () => {
    held.set('pi_test', [booking('b1', 2000)])
    await placed('pi_test', 500)
    await deliver('charge.refunded', charge({}))
    const [row] = await raised()
    expect(row!.reverses.map((part) => part.doc)).toEqual(['b1', 'by-hand-1'])
  })

  it('names a record once where the person placed it on what a module keeps', async () => {
    held.set('pi_test', [donation('by-hand-1')])
    await placed('pi_test')
    await deliver('charge.refunded', charge({}))
    expect(marked).toEqual(['by-hand-1'])
    expect(await raised()).toEqual([])
  })

  it('raises a dispute of it for a person, once', async () => {
    await placed('pi_test')
    const dispute = {
      amount: 2500,
      charge: 'ch_test',
      currency: 'usd',
      id: 'dp_hand',
      object: 'dispute',
      payment_intent: 'pi_test',
      payment_method_details: { type: 'card' },
      reason: 'fraudulent',
      status: 'needs_response',
    }
    await deliver('charge.dispute.created', dispute)
    await deliver('charge.dispute.created', dispute)
    const [row, ...more] = await raised()
    expect(more).toEqual([])
    expect(row!.reverses).toMatchObject([{ doc: 'by-hand-1' }])
    expect(row!.memo).toMatch(
      /It paid for: Donation by-hand-1.*Nothing was changed here/,
    )
  })

  it('raises a refund that failed of it', async () => {
    await placed('pi_test')
    await deliver(
      'refund.failed',
      {
        amount: 2500,
        charge: 'ch_test',
        currency: 'usd',
        id: 're_hand',
        object: 'refund',
        payment_intent: 'pi_test',
      },
      undefined,
      charge({ amount_refunded: 0, refunded: false }),
    )
    const [row] = await raised()
    expect(row!.reverses).toMatchObject([{ doc: 'by-hand-1' }])
  })

  it('finds a month raised by its invoice, and a first month raised by its subscription', async () => {
    await placed('in_month')
    invoices = [{ billing_reason: 'subscription_cycle', id: 'in_month' }]
    await deliver('charge.refunded', charge({}))
    expect((await raised()).map((row) => row.reverses[0]!.doc)).toEqual([
      'by-hand-1',
    ])
    await payload.delete({
      collection: 'incoming-payments',
      where: { id: { exists: true } },
      overrideAccess: true,
    })
    await placed('sub_test')
    invoices = [
      {
        billing_reason: 'subscription_create',
        id: 'in_first',
        parent: { subscription_details: { subscription: 'sub_test' } },
      },
    ]
    await deliver('charge.refunded', charge({ id: 'ch_first' }))
    expect((await raised()).map((row) => row.sourceKey)).toEqual([
      'ch_first:2500',
    ])
  })

  it('leaves a later month alone where only the first was raised by its subscription', async () => {
    await placed('sub_test')
    invoices = [
      {
        billing_reason: 'subscription_cycle',
        id: 'in_later',
        parent: { subscription_details: { subscription: 'sub_test' } },
      },
    ]
    await deliver('charge.refunded', charge({}))
    expect(await raised()).toEqual([])
  })

  it('leaves one set aside alone: whoever set it aside dealt with it', async () => {
    const {
      created: [id],
    } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount: 2500,
          currency: 'usd',
          key: 'pi_test:no-donor',
          method: 'other',
          receivedAt: '2026-09-01T00:00:00.000Z',
          reference: 'pi_test',
        },
      ],
      source: 'stripe',
    })
    await setIncomingPaymentAside({
      id: id!,
      payload,
      reason: 'Refunded in Stripe',
      req: await createPayloadRequest({ payload, user: admin as never }),
    })
    await deliver('charge.refunded', charge({}))
    expect(await raised()).toEqual([])
  })
})

describe('a refund in the inbox', () => {
  it('is offered nothing, is never allocated, and is set aside with what was done', async () => {
    held.set('pi_test', [booking('b1', 2500)])
    await deliver('charge.refunded', charge({}))
    const [row] = await rows()
    const req = await createPayloadRequest({ payload, user: admin as never })
    const { candidates } = await suggestAllocations({
      payload,
      payment: row!,
      req,
    })
    expect(candidates).toEqual([])
    await expect(
      allocateIncomingPayment({
        id: row!.id,
        parts: [{ amount: 2500, kind: 'create', target: 'anything' }] as never,
        payload,
        req,
      }),
    ).rejects.toThrow(/never|not allocated/)
    const done = await setIncomingPaymentAside({
      id: row!.id,
      payload,
      reason: 'Booking cancelled at the guest’s request',
      req,
    })
    expect(done).toMatchObject({ status: 'ignored' })
  })
})
