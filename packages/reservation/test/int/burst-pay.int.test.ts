import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { createBookingCheckout } from '../../src/server/checkout'
import { placeRegistration } from '../../src/server/registration-placement'

/**
 * As many members as the database pool has connections, plus one, press
 * "Pay" at once while Stripe is slow to answer. Each checkout reads on its
 * own transaction's connection and takes no second one, so every checkout
 * opens once Stripe answers, rather than each holding a connection while it
 * waits for another.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const HOUR = 60 * 60 * 1000

let gated = false
let openGate: () => void = () => {}
let gate = Promise.resolve()
/** Stripe calls made. */
const asked: string[] = []
let pages = 0

const slow = async (call: string) => {
  asked.push(call)
  if (gated) await gate
}

const fakeStripe = {
  checkout: {
    sessions: {
      create: async (params: {
        line_items: { price_data: { unit_amount: number } }[]
      }) => {
        await slow('sessions.create')
        const id = `cs_burst_pay_${stamp}_${++pages}`
        return {
          amount_total: params.line_items.reduce(
            (sum, line) => sum + line.price_data.unit_amount,
            0,
          ),
          id,
          status: 'open',
          url: `https://checkout.test/${id}`,
        }
      },
      expire: async (id: string) => ({ id, status: 'expired' }),
      retrieve: async (id: string) => {
        await slow('sessions.retrieve')
        return { id, status: 'expired', url: null }
      },
    },
  },
  customers: {
    create: async () => {
      await slow('customers.create')
      return { id: `cus_burst_pay_${stamp}_${crypto.randomUUID()}` }
    },
  },
  paymentIntents: {
    retrieve: async (id: string) => ({
      id,
      latest_charge: { amount_refunded: 0, disputed: false, id: `ch_${id}` },
    }),
  },
}

type Pool = {
  idleCount: number
  options: { max?: number }
  totalCount: number
  waitingCount: number
}

let event: { id: string; sessions?: { id?: null | string }[]; title: string }

beforeAll(async () => {
  payload = await getPayload({ config })
  getPaymentOptions(payload).processors[0]!.client = () => fakeStripe as never
  const waiver = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: 'published',
      body: {
        root: {
          type: 'root',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'text',
                  detail: 0,
                  format: 0,
                  mode: 'normal',
                  style: '',
                  text: 'I take part at my own risk.',
                  version: 1,
                },
              ],
              direction: 'ltr',
              format: '',
              indent: 0,
              textFormat: 0,
              version: 1,
            },
          ],
          direction: 'ltr',
          format: '',
          indent: 0,
          version: 1,
        },
      },
      effectiveDate: new Date().toISOString(),
      slug: `burst-pay-waiver-${stamp}`,
      title: `Burst pay waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Burst pay hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `burst-pay-hall-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  const start = new Date(Date.now() + 300 * HOUR)
  const made = await payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      attendance: 'any-sessions',
      location: location.id,
      pricing: {
        amount: 4000,
        currency: 'usd',
        mode: 'fixed',
        settlement: 'now',
        unit: 'per-party',
      },
      sessions: [
        {
          capacity: 50,
          endTime: new Date(start.getTime() + 2 * HOUR).toISOString(),
          label: 'Day 1',
          startTime: start.toISOString(),
        },
      ],
      slug: `burst-pay-${stamp}`,
      title: `Burst pay ${stamp}`,
      waiver: waiver.id,
    } as never,
    overrideAccess: true,
  })
  event = (await payload.findByID({
    collection: 'events',
    depth: 0,
    id: made.id,
    overrideAccess: true,
  })) as never
})

afterAll(async () => {
  openGate()
  await payload.db.destroy?.()
})

/** A member and their registration for the event, owing its price now. */
const registerMember = async () => {
  const user = (await payload.create({
    collection: 'users',
    data: {
      email: `burst-pay-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Burst',
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as { id: string }
  const registration = await placeRegistration({
    customerId: user.id,
    event: event as never,
    party: [],
    req: await createPayloadRequest({ payload, user: user as never }),
    sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
    waiverAccepted: true,
  } as never)
  const booking = await payload.findByID({
    collection: 'registrations',
    depth: 0,
    id: registration.id,
    overrideAccess: true,
  })
  return { booking, user }
}

const pay = async ({
  booking,
  user,
}: Awaited<ReturnType<typeof registerMember>>) =>
  createBookingCheckout({
    booking: booking as never,
    collection: 'registrations',
    locale: 'en',
    req: await createPayloadRequest({ payload, user: user as never }),
    title: event.title,
    user: user as never,
  })

const waitFor = async (check: () => boolean, ms: number) => {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return check()
}

describe('a burst of members paying', () => {
  it('opens every checkout once a slow Stripe answers', async () => {
    const pool = (payload.db as unknown as { pool: Pool }).pool
    const size = pool.options.max ?? 10
    expect(size).toBe(10)
    const members = []
    for (let index = 0; index <= size; index += 1) {
      members.push(await registerMember())
    }
    asked.length = 0
    gate = new Promise<void>((resolve) => {
      openGate = resolve
    })
    gated = true
    const paid = members.map((member) =>
      pay(member).then(
        () => 'opened',
        (error: Error) => `failed: ${error.message}`,
      ),
    )
    let atStripe = 0
    try {
      // The scenario ran: the pool's checkouts are waiting on Stripe.
      await waitFor(() => asked.length >= size, 15_000)
      atStripe = asked.length
      expect(atStripe, 'checkouts at Stripe').toBeGreaterThan(0)
    } finally {
      gated = false
      openGate()
    }
    const outcome = await Promise.race([
      Promise.all(paid).then((all) => all.join(', ')),
      new Promise<string>((resolve) =>
        setTimeout(
          () =>
            resolve(
              `not done 20 s after Stripe answered; pool ${pool.totalCount} open, ${pool.idleCount} idle, ${pool.waitingCount} waiting`,
            ),
          20_000,
        ),
      ),
    ])
    expect(outcome, `${size + 1} checkouts once Stripe answers`).toBe(
      members.map(() => 'opened').join(', '),
    )
  })
})
