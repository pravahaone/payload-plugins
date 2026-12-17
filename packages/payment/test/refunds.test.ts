import { beforeEach, describe, expect, it } from 'vitest'

import type { Config, PayloadRequest } from 'payload'

import { registerRefunds, type RefundableRecord } from '../src'
import { REFUND_STRIPE_WEBHOOKS } from '../src/stripe'

/**
 * The refund and dispute route over stand-ins: a module that keeps its own
 * count of what a payment paid for, one that leaves everything to a person,
 * an inbox that keeps what is raised, and Stripe as it stands when an event
 * is handled. What each event asks of the module, what it raises, and that
 * an event late, again or out of order leaves what Stripe holds.
 */

type Row = { id: number; memo: string; sourceKey: string }

/** What the stand-ins hold, by payment intent, and what they were asked to do. */
const held = new Map<string, RefundableRecord[]>()
let asked: string[]
/** What the module was asked to tell its people of a dispute. */
let told: string[]
/** What the module was last told a dispute and its payment were. */
let getTold: unknown
let rows: Row[]
/** Whether the module that marks its own holds the record as disputed. */
let disputed: boolean
/** What Stripe holds when an event is handled, where it is no longer what the event carries. */
let now: Record<string, unknown> | undefined
/** Every refund of a charge that lists its latest alone. */
let all: { amount: number; status: string }[]
let unreachable: boolean
/** The site's zone, where a test gives it one. */
let zone: string | undefined
/** The inbox's rows a person allocated, by the reference each was raised under. */
let placed: {
  allocations: {
    amount: number
    collection: string
    doc: string
    target: string
  }[]
  reference: string
}[]

const of = (paymentIntent: string, collection: string) =>
  (held.get(paymentIntent) ?? []).filter((r) => r.collection === collection)

const request = (): PayloadRequest => {
  const config = {
    ...(zone ? { admin: { timezones: { defaultTimezone: zone } } } : {}),
    custom: {},
  } as unknown as Config
  registerRefunds(config, {
    find: async ({ paymentId }) => of(paymentId, 'donations'),
    markDisputed: async ({ amount, reason, record }) => {
      disputed = true
      asked.push(`disputed ${record.doc} ${amount} ${reason}`)
    },
    markPartRefunded: async ({ record, refunded }) => {
      asked.push(`part ${record.doc} ${refunded}`)
    },
    markRefunded: async ({ record }) => {
      asked.push(`refunded ${record.doc}`)
    },
    owner: 'test.donations',
    tellOfDispute: async ({
      dispute,
      inbox,
      paymentId,
      processor,
      record,
      step,
    }) => {
      told.push(`${step} ${record.doc} ${dispute.id} row ${inbox}`)
      getTold = { dispute, paymentId, processor }
    },
    unmarkDisputed: async ({ record }) => {
      disputed = false
      asked.push(`undisputed ${record.doc}`)
    },
  })
  registerRefunds(config, {
    find: async ({ paymentId }) => of(paymentId, 'bookings'),
    owner: 'test.bookings',
  })
  return {
    payload: {
      config,
      count: async ({
        where,
      }: {
        where: { and: [unknown, { sourceKey: { equals: string } }] }
      }) => ({
        totalDocs: rows.filter(
          (row) => row.sourceKey === where.and[1].sourceKey.equals,
        ).length,
      }),
      find: async ({
        where,
      }: {
        where: { and: [unknown, unknown, { reference: { in: string[] } }] }
      }) => ({
        docs: placed.filter(({ reference }) =>
          where.and[2].reference.in.includes(reference),
        ),
      }),
      create: async ({ data }: { data: Omit<Row, 'id'> }) => {
        const row = { ...data, id: rows.length + 1 }
        rows.push(row)
        return row
      },
    },
  } as unknown as PayloadRequest
}

/** Stripe, read for the charge or the dispute an event is of: what a test says it holds now, else what the event carries. */
const stripe = (object: Record<string, unknown>) => {
  const read = async () => {
    if (unreachable) throw new Error('Stripe is unreachable')
    return now ?? object
  }
  return {
    charges: { retrieve: read },
    disputes: { retrieve: read },
    invoicePayments: { list: async () => ({ data: [] }) },
    refunds: { list: () => ({ autoPagingToArray: async () => all }) },
  } as never
}

const deliver = (
  type: string,
  object: Record<string, unknown>,
  previous?: Record<string, unknown>,
) =>
  REFUND_STRIPE_WEBHOOKS[type]!({
    event: {
      created: 1790870400,
      data: { object, ...(previous ? { previous_attributes: previous } : {}) },
      type,
    } as never,
    req: request(),
    stripe: stripe(object),
  })

/** A charge's refunds as Stripe lists them. */
const getList = (...refunds: [amount: number, status?: string][]) => ({
  data: refunds.map(([amount, status = 'succeeded']) => ({ amount, status })),
  has_more: false,
})

/** A charge, refunded in one refund that went through unless its `refunds` say otherwise. */
const charge = ({ amount_refunded = 2500, ...fields }) => ({
  amount: 2500,
  amount_captured: 2500,
  amount_refunded,
  currency: 'usd',
  id: 'ch_test',
  payment_intent: 'pi_test',
  payment_method_details: { type: 'card' },
  refunded: true,
  refunds: getList([amount_refunded]),
  ...fields,
})

const failed = (amount: number) => ({
  amount,
  charge: 'ch_test',
  currency: 'usd',
  failure_reason: 'expired_or_canceled_card',
  id: `re_${amount}`,
  payment_intent: 'pi_test',
})

const dispute = (status: string, fields: Record<string, unknown> = {}) => ({
  amount: 2500,
  charge: 'ch_test',
  currency: 'usd',
  evidence_details: { due_by: 1791734400 },
  id: 'dp_test',
  payment_intent: 'pi_test',
  payment_method_details: { type: 'card' },
  reason: 'product_not_received',
  status,
  ...fields,
})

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

beforeEach(() => {
  held.clear()
  asked = []
  told = []
  getTold = undefined
  rows = []
  disputed = false
  now = undefined
  all = []
  unreachable = false
  zone = undefined
  placed = []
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

describe('the refund and dispute route', () => {
  it('handles Stripe’s refund and dispute events, and no other', () => {
    expect(Object.keys(REFUND_STRIPE_WEBHOOKS).sort()).toEqual([
      'charge.dispute.closed',
      'charge.dispute.created',
      'charge.dispute.funds_reinstated',
      'charge.dispute.funds_withdrawn',
      'charge.refunded',
      'refund.failed',
    ])
  })

  it('gives a part refunded to the module that keeps count, with what Stripe holds as gone back, and raises it saying so', async () => {
    held.set('pi_test', [donation('g1')])
    const part = charge({ amount_refunded: 1000, refunded: false })
    await deliver('charge.refunded', part, { amount_refunded: 0 })
    await deliver('charge.refunded', part, { amount_refunded: 0 })
    expect(asked).toEqual(['part g1 1000', 'part g1 1000'])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.memo).toMatch(
      /\$10\.00 of a payment of \$25\.00 .* recorded on: Donation g1\. Set/,
    )

    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 1600, refunded: false }),
      { amount_refunded: 1000 },
    )
    expect(asked.at(-1)).toBe('part g1 1600')
    expect(rows.map((row) => row.sourceKey)).toEqual([
      'ch_test:1000',
      'ch_test:1600',
    ])
  })

  it('leaves a part alone where the record is not the whole payment, or its module keeps no count', async () => {
    held.set('pi_test', [donation('g1', 2000)])
    held.set('pi_stay', [booking('b1', 2500)])
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 500, refunded: false }),
    )
    await deliver(
      'charge.refunded',
      charge({
        amount_refunded: 500,
        id: 'ch_stay',
        payment_intent: 'pi_stay',
        refunded: false,
      }),
    )
    expect(asked).toEqual([])
    expect(rows.map((row) => row.memo)).toEqual([
      expect.stringMatching(/Nothing was changed here/),
      expect.stringMatching(/Nothing was changed here/),
    ])
  })

  it('counts a failed refund no more, whether or not Stripe took it out of the charge’s own count, and raises the failure once', async () => {
    held.set('pi_test', [donation('g1')])
    const refunds = getList([1700], [800, 'failed'])
    for (const counted of [1700, 2500]) {
      now = charge({
        amount_refunded: counted,
        refunded: counted === 2500,
        refunds,
      })
      await deliver('refund.failed', failed(800))
    }
    expect(asked).toEqual(['part g1 1700', 'part g1 1700'])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.memo).toMatch(
      /\$8\.00 failed \(expired_or_canceled_card\).*no longer counts as gone back on: Donation g1\./,
    )
  })

  it('marks by the charge as Stripe holds it when a refund’s event comes again after the refund failed or was cancelled', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.refunded', charge({}))
    now = charge({
      amount_refunded: 0,
      refunded: false,
      refunds: getList([1500, 'failed'], [1000, 'canceled']),
    })
    await deliver('charge.refunded', charge({}))
    expect(asked).toEqual(['refunded g1', 'part g1 0'])
    expect(rows).toEqual([])
  })

  it('marks the whole by a later refund when a part’s event is handled after it', async () => {
    held.set('pi_test', [donation('g1')])
    now = charge({ refunds: getList([1000], [1500]) })
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 1000, refunded: false }),
    )
    expect(asked).toEqual(['refunded g1'])
    expect(rows.map((row) => row.sourceKey)).toEqual(['ch_test:1000'])
  })

  it('counts every refund of a charge refunded in more parts than it lists', async () => {
    held.set('pi_test', [donation('g1')])
    all = [...getList([100], [100, 'failed'], [300]).data]
    await deliver(
      'charge.refunded',
      charge({
        amount_refunded: 400,
        refunded: false,
        refunds: { ...getList([300]), has_more: true },
      }),
    )
    expect(asked).toEqual(['part g1 400'])
  })

  it('throws where Stripe cannot be read, with nothing asked, raised or told, so that the event comes again', async () => {
    held.set('pi_test', [donation('g1')])
    unreachable = true
    for (const [type, object] of [
      ['charge.refunded', charge({})],
      ['refund.failed', failed(800)],
      ['charge.dispute.created', dispute('needs_response')],
      ['charge.dispute.closed', dispute('won')],
    ] as const) {
      await expect(deliver(type, object)).rejects.toThrow(
        'Stripe is unreachable',
      )
    }
    expect([asked, rows, told]).toEqual([[], [], []])
  })

  it('raises an inquiry saying no money was taken, and marks nothing', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('warning_needs_response'))
    await deliver('charge.dispute.closed', dispute('warning_closed'))
    expect(asked).toEqual([])
    expect(rows.map((row) => row.sourceKey)).toEqual(['dp_test:inquiry'])
    expect(rows[0]!.memo).toMatch(/an inquiry, which takes no money/)
    expect(rows[0]!.memo).not.toMatch(/taken it back/)
  })

  it('marks a dispute once its money is taken, and raises it once', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('needs_response'))
    await deliver('charge.dispute.funds_withdrawn', dispute('needs_response'))
    expect(asked).toEqual([
      'disputed g1 2500 product_not_received',
      'disputed g1 2500 product_not_received',
    ])
    expect(rows.map((row) => row.sourceKey)).toEqual(['dp_test:created'])
    expect(rows[0]!.memo).toMatch(
      /disputed \$25\.00 of a payment \(product not received\).*by October 11, 2026 at 4:00\sPM UTC\..*Marked disputed.*: Donation g1\. Set/,
    )
  })

  it('writes when evidence is due on the site’s clock, with its time, so the day is the site’s day', async () => {
    // 03:00 UTC on 21 December is 9 PM on 20 December in Chicago: staff
    // who answer on the morning of the 21st have missed it.
    zone = 'America/Chicago'
    held.set('pi_test', [donation('g1')])
    const due = { evidence_details: { due_by: 1797822000 } }
    await deliver(
      'charge.dispute.created',
      dispute('warning_needs_response', due),
    )
    await deliver(
      'charge.dispute.funds_withdrawn',
      dispute('needs_response', due),
    )
    // Some ICU versions put a narrow space before "PM", so match any space.
    expect(rows.map((row) => row.memo)).toEqual([
      expect.stringMatching(
        /answer it in Stripe's dashboard by December 20, 2026 at 9:00\sPM CST,/,
      ),
      expect.stringMatching(
        /evidence is due in Stripe's dashboard by December 20, 2026 at 9:00\sPM CST\./,
      ),
    ])
  })

  it('raises an inquiry again when its money is taken after all, and says so of another amount', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('warning_needs_response'))
    await deliver(
      'charge.dispute.funds_withdrawn',
      dispute('needs_response', { amount: 7500 }),
    )
    expect(asked).toEqual(['disputed g1 7500 product_not_received'])
    expect(rows.map((row) => row.sourceKey)).toEqual([
      'dp_test:inquiry',
      'dp_test:created',
    ])
    expect(rows[1]!.memo).toMatch(/another amount than the payment/)
  })

  it('takes the mark back when the dispute is won, by either event, and raises it once', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('needs_response'))
    await deliver('charge.dispute.closed', dispute('won'))
    await deliver('charge.dispute.funds_reinstated', dispute('won'))
    expect(asked.slice(1)).toEqual(['undisputed g1', 'undisputed g1'])
    expect(rows.map((row) => row.sourceKey)).toEqual([
      'dp_test:created',
      'dp_test:won',
    ])
    expect(rows[1]!.memo).toMatch(/was won.*Not marked disputed/)
  })

  it('keeps a lost dispute marked, though the part already refunded is reinstated', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.closed', dispute('lost'))
    await deliver('charge.dispute.funds_reinstated', dispute('lost'))
    expect(asked).toEqual([
      'disputed g1 2500 product_not_received',
      'disputed g1 2500 product_not_received',
    ])
    expect(rows.map((row) => row.sourceKey)).toEqual(['dp_test:lost'])
    expect(rows[0]!.memo).toMatch(/was lost.*Still marked disputed/)

    // A late win returns the money, and is its own row.
    await deliver('charge.dispute.funds_reinstated', dispute('won'))
    expect(asked.at(-1)).toBe('undisputed g1')
    expect(rows.map((row) => row.sourceKey)).toContain('dp_test:won')
  })

  it('has the module tell of a dispute opened, won or lost, once for each row it raises', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('needs_response'))
    await deliver('charge.dispute.created', dispute('needs_response'))
    await deliver('charge.dispute.funds_withdrawn', dispute('needs_response'))
    expect(told).toEqual(['created g1 dp_test row 1'])
    expect(getTold).toEqual({
      dispute: {
        amount: 2500,
        currency: 'usd',
        dueBy: '2026-10-11T16:00:00.000Z',
        id: 'dp_test',
        reason: 'product_not_received',
      },
      paymentId: 'pi_test',
      processor: 'stripe',
    })

    await deliver('charge.dispute.closed', dispute('lost'))
    await deliver('charge.dispute.funds_reinstated', dispute('lost'))
    await deliver('charge.dispute.funds_reinstated', dispute('won'))
    await deliver('charge.dispute.closed', dispute('won'))
    expect(told.slice(1)).toEqual([
      'lost g1 dp_test row 2',
      'won g1 dp_test row 3',
    ])
  })

  it('leaves a dispute as Stripe holds it, in whatever order its events are handled, and raises each step once', async () => {
    const opened = [
      ['created', 'needs_response'],
      ['funds_withdrawn', 'needs_response'],
    ] as const
    for (const { ends, events, stays } of [
      { ends: 'under_review', events: [...opened], stays: true },
      {
        ends: 'won',
        events: [
          ...opened,
          ['closed', 'won'],
          ['funds_reinstated', 'won'],
        ] as const,
        stays: false,
      },
      {
        ends: 'lost',
        events: [...opened, ['closed', 'lost']] as const,
        stays: true,
      },
      // Lost, and won late.
      {
        ends: 'won',
        events: [
          ...opened,
          ['closed', 'lost'],
          ['funds_reinstated', 'won'],
        ] as const,
        stays: false,
      },
    ]) {
      for (const order of orders([...events])) {
        held.set('pi_test', [donation('g1')])
        rows = []
        told = []
        disputed = !stays
        now = dispute(ends)
        for (const [type, status] of order) {
          await deliver(`charge.dispute.${type}`, dispute(status))
        }
        expect(disputed).toBe(stays)
        expect(rows).toHaveLength(1)
        expect(told).toHaveLength(1)
      }
    }
  })

  it('leaves a dispute that was won unmarked when its opening is handled after, and one won late', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.closed', dispute('lost'))
    expect(disputed).toBe(true)
    now = dispute('won')
    await deliver('charge.dispute.funds_reinstated', dispute('won'))
    await deliver('charge.dispute.created', dispute('needs_response'))
    await deliver('charge.dispute.funds_withdrawn', dispute('needs_response'))
    await deliver('charge.dispute.closed', dispute('lost'))
    expect(disputed).toBe(false)
    expect(rows.map((row) => row.sourceKey)).toEqual([
      'dp_test:lost',
      'dp_test:won',
    ])
    expect(told).toEqual(['lost g1 dp_test row 1', 'won g1 dp_test row 2'])
  })

  it('asks nobody to tell of an inquiry', async () => {
    held.set('pi_test', [donation('g1')])
    await deliver('charge.dispute.created', dispute('warning_needs_response'))
    await deliver('charge.dispute.closed', dispute('warning_closed'))
    expect(told).toEqual([])
  })
})

describe('a payment two records shared', () => {
  const shared = () =>
    held.set('pi_test', [booking('b1', 2000), donation('g1', 500)])

  it('has its donation marked by a dispute and unmarked by its win, the booking left to a person, and says so', async () => {
    shared()
    await deliver('charge.dispute.created', dispute('needs_response'))
    expect(asked).toEqual(['disputed g1 2500 product_not_received'])
    await deliver('charge.dispute.closed', dispute('lost'))
    await deliver('charge.dispute.funds_reinstated', dispute('won'))
    expect(asked.at(-1)).toBe('undisputed g1')
    expect(rows.map((row) => row.memo)).toEqual([
      expect.stringMatching(
        /Marked disputed.*: Donation g1\. Nothing else was changed here: decide what stands of the rest\. Set/,
      ),
      expect.stringMatching(
        /Still marked disputed.*: Donation g1\. Nothing else/,
      ),
      expect.stringMatching(
        /Not marked disputed.*: Donation g1\. Nothing else/,
      ),
    ])
    expect(told).toEqual([
      'created g1 dp_test row 1',
      'lost g1 dp_test row 2',
      'won g1 dp_test row 3',
    ])
  })

  it('has its donation marked refunded by the whole of it refunded, and raises it for the booking', async () => {
    shared()
    await deliver('charge.refunded', charge({}))
    await deliver('charge.refunded', charge({}))
    expect(asked).toEqual(['refunded g1', 'refunded g1'])
    expect(rows).toHaveLength(1)
    expect(rows[0]!.memo).toMatch(
      /whole payment of \$25\.00 .* recorded on: Donation g1\. Nothing else was changed here/,
    )
  })

  it('is a person’s where a part of it was refunded, since nothing says whose', async () => {
    shared()
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 500, refunded: false }),
    )
    now = charge({ refunds: getList([300], [200, 'failed']) })
    await deliver('refund.failed', failed(200))
    expect(asked).toEqual([])
    expect(rows.map((row) => row.memo)).toEqual([
      expect.stringMatching(/Nothing was changed here: decide what stands/),
      expect.stringMatching(/Nothing was changed here: decide what stands/),
    ])
  })

  it('has its donation count nothing as gone back once every refund of it failed', async () => {
    shared()
    await deliver('charge.refunded', charge({}))
    now = charge({ refunds: getList([2500, 'failed']) })
    await deliver('refund.failed', failed(2500))
    expect(asked).toEqual(['refunded g1', 'part g1 0'])
    expect(rows[1]!.memo).toMatch(
      /no longer counts as gone back on: Donation g1\. Nothing else/,
    )
  })

  it('marks each of two records that mark their own once, by its own share, and raises nothing for the whole', async () => {
    held.set('pi_test', [donation('g1', 1000), donation('g2', 1500)])
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 1000, refunded: false }),
    )
    expect(asked).toEqual([])
    await deliver('charge.refunded', charge({}))
    expect(asked).toEqual(['refunded g1', 'refunded g2'])
    expect(rows.map((row) => row.sourceKey)).toEqual(['ch_test:1000'])
  })

  it('is marked by a whole refund where its records are not the whole of it', async () => {
    // All of it went back, so each record found is refunded; the part paid
    // for by nothing found is still raised.
    held.set('pi_test', [booking('b1', 1000), donation('g1', 500)])
    await deliver('charge.refunded', charge({}))
    expect(asked).toEqual(['refunded g1'])
    expect(rows[0]!.memo).toMatch(
      /recorded on: Donation g1\. Nothing else was changed here/,
    )
  })

  it('is left alone by a part refund where its records are not the whole of it', async () => {
    held.set('pi_test', [booking('b1', 1000), donation('g1', 500)])
    await deliver(
      'charge.refunded',
      charge({ amount_refunded: 500, refunded: false }),
    )
    expect(asked).toEqual([])
    expect(rows[0]!.memo).toMatch(/Nothing was changed here/)
  })

  it('raises a refund of a Stripe payment a person placed from the inbox', async () => {
    placed = [
      {
        allocations: [
          {
            amount: 2500,
            collection: 'donations',
            doc: 'g9',
            target: 'test.desk',
          },
        ],
        reference: 'pi_test',
      },
    ]
    await deliver('charge.refunded', charge({}))
    expect(asked).toEqual([])
    expect(rows.map((row) => row.memo)).toEqual([
      expect.stringMatching(
        /It paid for: test\.desk g9 \(\$25\.00\)\. Nothing was changed here/,
      ),
    ])
  })

  it('leaves a payment that nothing recognizes and nobody placed alone', async () => {
    await deliver('charge.refunded', charge({}))
    await deliver('charge.dispute.created', dispute('needs_response'))
    expect(rows).toEqual([])
  })
})
