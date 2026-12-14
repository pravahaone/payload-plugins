import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { mainLocationOf } from '@pravahaone/payload-location'
import {
  allocateIncomingPayment,
  allocationTargetsOf,
  giftRecorderOf,
  importBankCsv,
  receiveReport,
  recordIncomingPayments,
  reportPayment,
  suggestAllocations,
  voidIncomingPayment,
  type IncomingPaymentInput,
  type IncomingPaymentRow,
} from '@pravahaone/payload-payment'
import { dayInZone } from '@pravahaone/shared/zones'

import config from '../../dev/payload.config'
import { giftYearOf } from '../../src/lib/gift-zone'
import { DONATION_DONATIONS_TARGET } from '../../src/lib/inbox'

/**
 * A donation as something the payments inbox allocates to: a donation's own row, made by a person's confirmation and not
 * by typing; and the donation a person did type, which the payment that later
 * arrives is attached to instead of being recorded twice.
 */

let payload: Payload
const stamp = Date.now().toString(36)
let serial = 0

const user = async (name: string, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'users',
    data: {
      email: `${name}-${stamp}@example.test`,
      password: 'int-test-password-1',
      ...data,
    } as never,
    overrideAccess: true,
  })

const arrive = async (
  payment: Partial<IncomingPaymentInput> & { amount: number },
) => {
  serial += 1
  const { created } = await recordIncomingPayments({
    payload,
    req: await createPayloadRequest({ payload }),
    rows: [
      {
        currency: 'usd',
        key: `${stamp}-${serial}`,
        method: 'zelle',
        receivedAt: '2026-09-10T12:00:00.000Z',
        ...payment,
      },
    ],
    source: 'test',
  })
  return (await payload.findByID({
    collection: 'incoming-payments',
    id: created[0]!,
    depth: 0,
    overrideAccess: true,
  })) as unknown as IncomingPaymentRow & { status: string }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  // A donation is for a location; one confirmed from the inbox is
  // the main location's until someone says otherwise.
  if (!(await mainLocationOf(payload))) {
    await payload.create({
      collection: 'locations',
      data: { name: `Main ${stamp}`, slug: `inbox-main-${stamp}` } as never,
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a donation from the payments inbox', () => {
  it('is registered as what an incoming payment can be', () => {
    expect(allocationTargetsOf(payload).map((target) => target.key)).toContain(
      DONATION_DONATIONS_TARGET,
    )
  })

  it('is made by a person’s confirmation, and the payer is known from then on', async () => {
    const admin = await user('inbox-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('inbox-donor')
    const req = await createPayloadRequest({ user: admin as never, payload })

    const first = await arrive({
      amount: 15000,
      payer: { name: `DONOR ${stamp}` },
      reference: '2ZK0K9HFGHWB',
    })
    // A donation needs its donor, and nobody knows this payer yet.
    expect(first.status).toBe('unmatched')

    await allocateIncomingPayment({
      id: first.id,
      member: donor.id,
      parts: [
        { amount: 15000, kind: 'create', target: DONATION_DONATIONS_TARGET },
      ],
      payload,
      remember: true,
      req,
    })
    const donations = await payload.find({
      collection: 'donations',
      depth: 0,
      where: { donor: { equals: donor.id } },
      overrideAccess: true,
    })
    expect(donations.docs).toHaveLength(1)
    expect(donations.docs[0]).toMatchObject({
      amount: 15000,
      currency: 'usd',
      donatedAt: '2026-09-10T12:00:00.000Z',
      createdBy: { relationTo: 'users', value: admin.id },
      externalReference: '2ZK0K9HFGHWB',
      method: 'zelle',
      // The receipt waits for a person to send it.
      receiptSent: false,
      status: 'completed',
    })

    const second = await arrive({
      amount: 5000,
      payer: { name: `Donor  ${stamp}` },
    })
    expect(second.status).toBe('suggested')
    const offer = await suggestAllocations({ payload, payment: second, req })
    expect(offer).toMatchObject({ member: donor.id, via: 'pairing' })
    expect(offer.candidates.map((candidate) => candidate.kind)).toEqual([
      'create',
    ])
  })

  it('offers a donation for a payment in yen, and records it in yen', async () => {
    const admin = await user('inbox-yen-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('inbox-yen-donor')
    const req = await createPayloadRequest({ user: admin as never, payload })
    const yen = await arrive({ amount: 15000, currency: 'jpy' })

    const offer = await suggestAllocations({
      member: donor.id,
      payload,
      payment: yen,
      req,
    })
    expect(
      offer.candidates
        .filter((candidate) => candidate.target === DONATION_DONATIONS_TARGET)
        .map((candidate) => candidate.kind),
    ).toEqual(['create'])

    await allocateIncomingPayment({
      id: yen.id,
      member: donor.id,
      parts: [
        { amount: 15000, kind: 'create', target: DONATION_DONATIONS_TARGET },
      ],
      payload,
      req,
    })
    expect(
      (
        await payload.find({
          collection: 'donations',
          depth: 0,
          overrideAccess: true,
          where: { donor: { equals: donor.id } },
        })
      ).docs,
    ).toMatchObject([{ amount: 15000, currency: 'jpy' }])
  })

  it('attaches to the donation a person already typed in, and records nothing twice', async () => {
    const admin = await user('attach-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('attach-donor')
    const req = await createPayloadRequest({ user: admin as never, payload })
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: `zelle:attach ${stamp}`,
        label: `ATTACH ${stamp}`,
        member: donor.id,
      },
      overrideAccess: true,
    })
    // Typed at the office on the day the donor said they had sent it.
    const typed = await payload.create({
      collection: 'donations',
      data: {
        amount: 7500,
        currency: 'usd',
        donatedAt: '2026-09-08T12:00:00.000Z',
        donor: donor.id,
        method: 'zelle',
      } as never,
      user: admin,
      overrideAccess: true,
    })
    expect(typed.createdBy).toBeTruthy()

    const payment = await arrive({
      amount: 7500,
      payer: { name: `ATTACH ${stamp}` },
      reference: '30761847296',
    })
    const offer = await suggestAllocations({ payload, payment, req })
    expect(offer.candidates.map(({ doc, kind }) => ({ doc, kind }))).toEqual([
      { doc: String(typed.id), kind: 'attach' },
      { doc: undefined, kind: 'create' },
    ])

    await allocateIncomingPayment({
      id: payment.id,
      member: donor.id,
      parts: [
        {
          amount: 7500,
          doc: String(typed.id),
          kind: 'attach',
          target: DONATION_DONATIONS_TARGET,
        },
      ],
      payload,
      req,
    })
    const donations = await payload.find({
      collection: 'donations',
      depth: 0,
      where: { donor: { equals: donor.id } },
      overrideAccess: true,
    })
    expect(donations.docs).toHaveLength(1)
    // The statement's reference fills the one the person did not have.
    expect(donations.docs[0]!.externalReference).toBe('30761847296')

    // A second payment of the same amount is a second donation, not that one again.
    const again = await arrive({
      amount: 7500,
      payer: { name: `ATTACH ${stamp}` },
    })
    const next = await suggestAllocations({ payload, payment: again, req })
    expect(next.candidates.map((candidate) => candidate.kind)).toEqual([
      'create',
    ])
  })

  it('names a typed donation by its day where it was made', async () => {
    const admin = await user('east-attach-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('east-attach-donor')
    const east = await payload.create({
      collection: 'locations',
      data: {
        name: `Attach east ${stamp}`,
        slug: `inbox-attach-east-${stamp}`,
        timeZone: 'Pacific/Auckland',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: `zelle:east ${stamp}`,
        label: `EAST ${stamp}`,
        member: donor.id,
      },
      overrideAccess: true,
    })
    // 20:00 UTC on 9 September is 08:00 on 10 September in Auckland.
    await payload.create({
      collection: 'donations',
      data: {
        amount: 6500,
        currency: 'usd',
        donatedAt: '2026-09-09T20:00:00.000Z',
        donor: donor.id,
        location: east.id,
        method: 'zelle',
      } as never,
      user: admin,
      overrideAccess: true,
    })
    const payment = await arrive({
      amount: 6500,
      payer: { name: `EAST ${stamp}` },
    })
    const offer = await suggestAllocations({
      payload,
      payment,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    expect(
      offer.candidates.find((candidate) => candidate.kind === 'attach')?.label,
    ).toContain('entered for 2026-09-10')
  })

  it('offers a typed donation not yet matched, behind five newer ones that are', async () => {
    const admin = await user('behind-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('behind-donor')
    const req = await createPayloadRequest({ user: admin as never, payload })
    const payer = `BEHIND ${stamp}`
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: `zelle:behind ${stamp}`,
        label: payer,
        member: donor.id,
      },
      overrideAccess: true,
    })
    const type = (day: string) =>
      payload.create({
        collection: 'donations',
        data: {
          amount: 6100,
          currency: 'usd',
          donatedAt: `2026-09-${day}T12:00:00.000Z`,
          donor: donor.id,
          method: 'zelle',
        } as never,
        user: admin,
        overrideAccess: true,
      })
    // The oldest is still waiting for its money; the five newer ones each
    // already have theirs.
    const waiting = await type('06')
    for (const day of ['07', '08', '09', '10', '11']) {
      const matched = await type(day)
      const payment = await arrive({ amount: 6100, payer: { name: payer } })
      await allocateIncomingPayment({
        id: payment.id,
        member: donor.id,
        parts: [
          {
            amount: 6100,
            doc: String(matched.id),
            kind: 'attach',
            target: DONATION_DONATIONS_TARGET,
          },
        ],
        payload,
        req,
      })
    }

    const payment = await arrive({ amount: 6100, payer: { name: payer } })
    const offer = await suggestAllocations({ payload, payment, req })
    expect(offer.candidates.map(({ doc, kind }) => ({ doc, kind }))).toEqual([
      { doc: String(waiting.id), kind: 'attach' },
      { doc: undefined, kind: 'create' },
    ])
  })

  it('knows a payer by an email address its owner has proven, and by no other', async () => {
    const proven = await user('proven', { emailVerified: true })
    await user('unproven')
    const req = await createPayloadRequest({ payload })

    const known = await arrive({
      amount: 2000,
      method: 'paypal',
      payer: { email: `Proven-${stamp}@example.test`, name: 'Someone' },
    })
    expect(
      await suggestAllocations({ payload, payment: known, req }),
    ).toMatchObject({ member: proven.id, via: 'email' })

    const unknown = await arrive({
      amount: 2000,
      method: 'paypal',
      payer: { email: `unproven-${stamp}@example.test`, name: 'Someone Else' },
    })
    expect(
      await suggestAllocations({ payload, payment: unknown, req }),
    ).toMatchObject({ candidates: [], member: null })
  })
})

describe('a gift taken in person beside another module’s money', () => {
  it('is recorded by the gift recorder the module registers: entered by the person, at the location given, its receipt waiting', async () => {
    const recordGift = giftRecorderOf(payload)
    expect(recordGift).toBeDefined()
    const donor = await user('house-guest')
    const coordinator = await user('house-coordinator')
    const house = await payload.create({
      collection: 'locations',
      data: { name: `House ${stamp}`, slug: `gift-house-${stamp}` } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({
      payload,
      user: coordinator as never,
    })
    const recorded = await recordGift!({
      amount: 2500,
      currency: 'usd',
      donor: donor.id,
      givenWith: `A stay at House ${stamp}`,
      givenWithValue: 4000,
      key: `house-desk:${stamp}`,
      location: house.id,
      method: 'check',
      receivedAt: '2026-10-02T15:00:00.000Z',
      reference: ' 1042 ',
      req,
    })
    expect(recorded.collection).toBe('donations')
    const donation = await payload.findByID({
      collection: 'donations',
      depth: 0,
      id: recorded.doc,
      overrideAccess: true,
    })
    expect(donation).toMatchObject({
      amount: 2500,
      donatedAt: '2026-10-02T15:00:00.000Z',
      donor: donor.id,
      externalReference: '1042',
      givenWith: `A stay at House ${stamp}`,
      givenWithValue: 4000,
      location: house.id,
      method: 'check',
      receiptSent: false,
      status: 'completed',
    })
    expect(
      (donation as { createdBy?: { value?: unknown } }).createdBy?.value,
    ).toBe(coordinator.id)

    // A code that is not a currency is refused before anything is
    // written; any currency is kept as written, in lower case.
    await expect(
      recordGift!({
        amount: 3000,
        currency: 'XYZ',
        donor: donor.id,
        key: `house-desk:${stamp}:unknown`,
        method: 'cash',
        receivedAt: '2026-10-02T15:30:00.000Z',
        req,
      }),
    ).rejects.toMatchObject({
      data: {
        refusal: {
          key: 'donation.refusals.notACurrency',
          values: { currency: 'XYZ' },
        },
      },
      status: 400,
    })
    expect(
      (
        await payload.find({
          collection: 'donations',
          depth: 0,
          overrideAccess: true,
          where: {
            externalReference: { equals: `house-desk:${stamp}:unknown` },
          },
        })
      ).docs,
    ).toEqual([])
    for (const [currency, stored] of [
      ['EUR', 'eur'],
      ['JPY', 'jpy'],
    ]) {
      const kept = await recordGift!({
        amount: 3000,
        currency: currency!,
        donor: donor.id,
        key: `house-desk:${stamp}:${stored}`,
        method: 'cash',
        receivedAt: '2026-10-02T15:45:00.000Z',
        req,
      })
      expect(
        (
          await payload.findByID({
            collection: 'donations',
            depth: 0,
            id: kept.doc,
            overrideAccess: true,
          })
        ).currency,
      ).toBe(stored)
    }

    // A cash gift has no reference of its own: the caller's key stands in.
    const cash = await recordGift!({
      amount: 500,
      currency: 'usd',
      donor: donor.id,
      key: `house-desk:${stamp}:cash`,
      method: 'cash',
      receivedAt: '2026-10-02T16:00:00.000Z',
      req,
    })
    const main = await mainLocationOf(payload)
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: cash.doc,
        overrideAccess: true,
      }),
    ).toMatchObject({
      externalReference: `house-desk:${stamp}:cash`,
      location: main?.id,
    })
  })
})

describe('a gift its donor reports', () => {
  const methods = async () =>
    payload.updateGlobal({
      slug: 'payment-instructions' as never,
      data: {
        methods: [
          { handle: 'give@example.test', method: 'zelle' },
          { method: 'check', payee: 'Example Organization' },
        ],
      } as never,
      overrideAccess: true,
    })

  it('has no donation until the statement shows it, then is made for the chosen location and receipted', async () => {
    await methods()
    const north = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `North ${stamp}`,
        slug: `inbox-north-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    const donor = await user('reported-donor')
    const reference = `CTI${stamp}`.slice(0, 12).padEnd(12, 'g')
    const report = await reportPayment({
      input: {
        amount: 4000,
        details: { location: `inbox-north-${stamp}` },
        method: 'zelle',
        reference,
        target: DONATION_DONATIONS_TARGET,
      },
      req: await createPayloadRequest({ user: donor as never, payload }),
    })
    expect(report).toMatchObject({
      details: { location: north.id },
      doc: null,
      label: `A gift to North ${stamp}`,
      status: 'open',
    })
    const none = await payload.count({
      collection: 'donations',
      where: { donor: { equals: donor.id } },
      overrideAccess: true,
    })
    expect(none.totalDocs).toBe(0)

    serial += 1
    const { applied } = await recordIncomingPayments({
      payload,
      req: await createPayloadRequest({ payload }),
      rows: [
        {
          amount: 4000,
          currency: 'usd',
          key: `${stamp}-${serial}`,
          method: 'zelle',
          receivedAt: '2026-09-12T12:00:00.000Z',
          reference: reference.toUpperCase(),
        },
      ],
      settlesReports: true,
      source: 'test-statement',
    })
    expect(applied).toHaveLength(1)
    const { docs } = await payload.find({
      collection: 'donations',
      depth: 0,
      where: { donor: { equals: donor.id } },
      overrideAccess: true,
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      amount: 4000,
      location: north.id,
      method: 'zelle',
      // The donor asked, and the bank showed it: receipted at once, and
      // marked so only once the receipt is sent.
      receiptSent: false,
      status: 'completed',
    })
    // The receipt is queued in the allocation's transaction: one rolled
    // back would send none.
    const queued = await payload.count({
      collection: 'payload-jobs',
      overrideAccess: true,
      where: { 'input.to': { equals: donor.email } },
    })
    expect(queued.totalDocs).toBe(1)
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: docs[0]!.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ receiptSent: true })

    // The bank voids it: the gift stands for a person to decide, and the
    // line says its receipt is out.
    expect(
      await voidIncomingPayment({
        key: `${stamp}-${serial}`,
        payload,
        req: await createPayloadRequest({ payload }),
        source: 'test-statement',
      }),
    ).toBe('raised')
    const [line] = (
      await payload.find({
        collection: 'incoming-payments',
        overrideAccess: true,
        where: { sourceKey: { equals: `${stamp}-${serial}:void` } },
      })
    ).docs as { memo?: string }[]
    expect(line?.memo).toContain(
      `its receipt (${docs[0]!.publicId}, 2026-09-12) already sent to the donor`,
    )
    expect(
      await payload.findByID({
        collection: 'donations',
        id: docs[0]!.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ status: 'completed' })
  })

  it('dates a check received by staff on the day written on it', async () => {
    await methods()
    const admin = await user('reported-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('reported-check-donor')
    const writtenOn = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    const report = await reportPayment({
      input: {
        amount: 10000,
        check: {
          accountLast4: '4321',
          number: String(Date.now() % 100000),
          routing: '021000021',
          writtenOn,
        },
        method: 'check',
        target: DONATION_DONATIONS_TARGET,
      },
      req: await createPayloadRequest({ user: donor as never, payload }),
    })
    await receiveReport({
      id: report.id,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    const { docs } = await payload.find({
      collection: 'donations',
      depth: 0,
      where: { donor: { equals: donor.id } },
      overrideAccess: true,
    })
    expect(docs).toHaveLength(1)
    expect(docs[0]).toMatchObject({
      amount: 10000,
      donatedAt: `${writtenOn}T12:00:00.000Z`,
      externalReference: report.reference,
      method: 'check',
    })
  })

  it('dates a check for a place east of UTC+12 on the day written on it there', async () => {
    await methods()
    const admin = await user('reported-east-admin', {
      grants: [{ role: 'superuser' }],
    })
    await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Auckland ${stamp}`,
        slug: `inbox-auckland-${stamp}`,
        timeZone: 'Pacific/Auckland',
      } as never,
      overrideAccess: true,
    })
    const donor = await user('reported-east-donor')
    const writtenOn = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10)
    const report = await reportPayment({
      input: {
        amount: 5000,
        check: {
          accountLast4: '4321',
          number: String((Date.now() + 7) % 100000),
          routing: '021000021',
          writtenOn,
        },
        details: { location: `inbox-auckland-${stamp}` },
        method: 'check',
        target: DONATION_DONATIONS_TARGET,
      },
      req: await createPayloadRequest({ user: donor as never, payload }),
    })
    await receiveReport({
      id: report.id,
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    const [gift] = (
      await payload.find({
        collection: 'donations',
        depth: 0,
        where: { donor: { equals: donor.id } },
        overrideAccess: true,
      })
    ).docs
    expect(gift?.timeZone).toBe('Pacific/Auckland')
    // The receipt and the annual letter read its day there.
    expect(dayInZone(gift!.donatedAt, 'Pacific/Auckland')).toBe(writtenOn)
  })

  it('dates a gift from a bank export on its posting day where it was given, east of UTC+12 too', async () => {
    await methods()
    await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `East ${stamp}`,
        slug: `inbox-east-${stamp}`,
        timeZone: 'Pacific/Auckland',
      } as never,
      overrideAccess: true,
    })
    const admin = await user('bank-east-admin', {
      grants: [{ role: 'superuser' }],
    })
    const donor = await user('bank-east-donor')
    const reference = `KIR${stamp}`.slice(0, 12).padEnd(12, 'k')
    await reportPayment({
      input: {
        amount: 6000,
        details: { location: `inbox-east-${stamp}` },
        method: 'zelle',
        reference,
        target: DONATION_DONATIONS_TARGET,
      },
      req: await createPayloadRequest({ user: donor as never, payload }),
    })
    const { applied } = await importBankCsv({
      csv: [
        'Date,Description,Amount',
        `31/12/2026,ZELLE FROM EAST DONOR REF ${reference},60.00`,
      ].join('\n'),
      payload,
      profile: {
        columns: { amount: 2, description: 1, postingDate: 0 },
        currency: 'usd',
        dateFormat: 'DD/MM/YYYY',
        headerRows: 1,
        key: `east-${stamp}`,
        label: 'East bank',
        methods: [{ method: 'zelle', pattern: /ZELLE FROM (.+?) REF (\w+)/ }],
      },
      req: await createPayloadRequest({ user: admin as never, payload }),
    })
    expect(applied).toHaveLength(1)
    const [gift] = (
      await payload.find({
        collection: 'donations',
        depth: 0,
        where: { donor: { equals: donor.id } },
        overrideAccess: true,
      })
    ).docs
    expect(gift?.timeZone).toBe('Pacific/Auckland')
    // Posted on 31 December: that day's receipt, and that year's letter.
    expect(dayInZone(gift!.donatedAt, 'Pacific/Auckland')).toBe('2026-12-31')
    expect(giftYearOf(gift!)).toBe(2026)
  })
})
