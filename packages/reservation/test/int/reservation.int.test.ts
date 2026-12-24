import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import {
  allocateIncomingPayment,
  getPaymentOptions,
  recordIncomingPayments,
  registerDonationRecorder,
  suggestAllocations,
  voidIncomingPayment,
  type CounterDonation,
  type IncomingPaymentRow,
} from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { REFUND_STRIPE_WEBHOOKS } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/payload.config'
import { clearHostedGuestContact } from '../../src/server/hosted-guests'
import { STAYS_TARGET } from '../../src/server/inbox-target'
import { remindPayment } from '../../src/server/payment-reminder'
import {
  checkInStay,
  checkOutStay,
  getHouseDay,
  getHouses,
  getHouseStay,
  recordStayNoShow,
  recordStayPayment,
  undoStayCheckIn,
} from '../../src/server/stay-check-in'
import { sendStayRequestedEmails } from '../../src/server/stay-notifications'

/**
 * The account model, locations and this module on a site of its own roles,
 * against a real database: what `reservationPlugin()` installs and adds to locations, the
 * derived guest count, who may confirm a stay, and the self-service
 * deadline a guest is held to.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const HOUR = 60 * 60 * 1000

type User = {
  email: string
  id: number | string
  grants?: { role: string }[] | null
}

/** An account holding `roles`, each granted at the locations `at` names where it names any. */
const createUser = async (
  roles: string[],
  { at }: { at?: (number | string)[] } = {},
): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${(roles[0] ?? 'account').replace(':', '-')}-${stamp}-${crypto.randomUUID()}@example.test`,
      password: 'int-test-password-1',
      grants: roles.map((role) => ({
        note: 'test',
        role,
        ...(at ? { locations: at } : {}),
      })),
    } as never,
    overrideAccess: true,
  })) as User

let admin: User
let coordinator: User
let member: User
let locationId: number | string
let roomId: number | string
let stayTypeId: number | string

beforeAll(async () => {
  payload = await getPayload({ config })
  admin = await createUser(['reservation:administrator'])
  member = await createUser([])
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `House ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `house-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
  coordinator = await createUser(['reservation:stay-coordinator'], {
    at: [locationId],
  })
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
                  text: 'Stay terms.',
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
      slug: `house-terms-${stamp}`,
      title: `Stay terms ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  const stayType = await payload.create({
    collection: 'stay-types',
    data: {
      active: true,
      duration: 60,
      name: `Weekend ${stamp}`,
      waiver: waiver.id,
    } as never,
    overrideAccess: true,
  })
  stayTypeId = stayType.id
  const room = await payload.create({
    collection: 'stay-rooms',
    data: {
      active: true,
      location: locationId,
      name: `Room ${stamp}`,
      services: [stayTypeId],
    } as never,
    overrideAccess: true,
  })
  roomId = room.id
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stay = (overrides: Record<string, unknown> = {}) => ({
  customer: member.id,
  endTime: new Date(Date.now() + 96 * HOUR).toISOString(),
  resource: roomId,
  service: stayTypeId,
  startTime: new Date(Date.now() + 72 * HOUR).toISOString(),
  status: 'pending',
  waiverAccepted: true,
  ...overrides,
})

describe('reservation()', () => {
  it('installs the stays collections and extends locations', () => {
    for (const slug of ['reservations', 'stay-rooms', 'stay-types'] as const) {
      expect(payload.collections[slug], slug).toBeDefined()
    }
    const fields = payload.collections.locations!.config.fields.map((field) =>
      fieldAffectsData(field) ? field.name : undefined,
    )
    expect(fields).toContain('selfServiceDeadlineHours')
    // A location names nobody to a job: the grant says where.
    expect(fields).not.toContain('coordinators')
    expect(fields).not.toContain('checkInStaff')
  })

  it("relabels the plugin's customer as a member in the admin", () => {
    const translations = payload.config.i18n?.translations as {
      en?: { reservation?: { fieldCustomer?: string } }
    }
    expect(translations.en?.reservation?.fieldCustomer).toBe('Member')
  })
})

describe('a stay', () => {
  it('is kept in a room that does not list its type, for its coordinator to settle', async () => {
    const other = await payload.create({
      collection: 'stay-types',
      data: {
        active: true,
        duration: 60,
        name: `Other type ${Date.now()}`,
      } as never,
      overrideAccess: true,
    })
    const kept = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 5024 * HOUR).toISOString(),
        service: other.id,
        startTime: new Date(Date.now() + 5000 * HOUR).toISOString(),
      }) as never,
      depth: 0,
      overrideAccess: true,
      // As the request endpoint places it: on the member's request.
      user: member as never,
    })
    expect(kept.resource).toBe(roomId)
  })

  it('derives the guest count from the party', async () => {
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        party: [
          { ageGroup: 'adult', name: 'A' },
          { ageGroup: 'minor', name: 'B' },
        ],
      }) as never,
      overrideAccess: true,
    })
    expect(created.guestCount).toBe(3)
  })

  it("is confirmed by the location's coordinator or an admin, never by another staff member", async () => {
    // Looks after bookings everywhere, and is no coordinator here.
    const other = await createUser(['reservation:bookings'])
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        startTime: new Date(Date.now() + 200 * HOUR).toISOString(),
        endTime: new Date(Date.now() + 224 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'confirmed' } as never,
        user: other as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/coordinator/)
    const confirmed = await payload.update({
      collection: 'reservations',
      id: created.id,
      data: { status: 'confirmed' } as never,
      user: coordinator as never,
      overrideAccess: true,
    })
    expect(confirmed.status).toBe('confirmed')
  })

  it('cannot be confirmed without the waiver, and stamps when it is accepted', async () => {
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 424 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 400 * HOUR).toISOString(),
        waiverAccepted: false,
      }) as never,
      overrideAccess: true,
    })
    expect(created.waiverAcceptedAt).toBeFalsy()
    await expect(
      payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'confirmed' } as never,
        user: admin as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/waiver/)
    const accepted = await payload.update({
      collection: 'reservations',
      id: created.id,
      data: { waiverAccepted: true } as never,
      overrideAccess: true,
    })
    expect(accepted.waiverAcceptedAt).toBeTruthy()
  })

  it("asks its location's rule before its type's, and is confirmed without a waiver where none is asked", async () => {
    const set = (
      collection: 'locations' | 'stay-types',
      id: number | string,
      waiverRule: null | string,
    ) =>
      payload.update({
        collection,
        data: { waiverRule } as never,
        id,
        overrideAccess: true,
      })
    const confirm = async (hours: number) => {
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          endTime: new Date(Date.now() + (hours + 24) * HOUR).toISOString(),
          startTime: new Date(Date.now() + hours * HOUR).toISOString(),
          waiverAccepted: false,
        }) as never,
        overrideAccess: true,
      })
      return payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'confirmed' } as never,
        user: admin as never,
        overrideAccess: true,
      })
    }
    try {
      await set('stay-types', stayTypeId, 'none')
      expect((await confirm(3200)).status).toBe('confirmed')
      // The location's rule outranks the type's.
      await set('locations', locationId, 'ask')
      await expect(confirm(3300)).rejects.toThrow(/waiver/)
      await set('locations', locationId, 'none')
      await set('stay-types', stayTypeId, 'ask')
      expect((await confirm(3400)).status).toBe('confirmed')
    } finally {
      await set('locations', locationId, null)
      await set('stay-types', stayTypeId, null)
    }
  })

  it("holds the guest to the location's deadline for details and cancellation, and staff to none", async () => {
    // Two stays in one room, one ending before the other begins.
    const soon = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 7 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 4 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'reservations',
        id: soon.id,
        data: { travelNotes: 'Arriving late' } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/6 hours/)
    await expect(
      payload.update({
        collection: 'reservations',
        id: soon.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/6 hours/)

    const later = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 40 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 8 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    const edited = await payload.update({
      collection: 'reservations',
      id: later.id,
      data: { travelNotes: 'Arriving early' } as never,
      overrideAccess: false,
      user: member as never,
    })
    expect(edited.travelNotes).toBe('Arriving early')
    // The room and the stay type are staff's to allocate, inside the
    // window or out of it: the guest's write of either is dropped.
    const otherRoom = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Other room ${Date.now()}`,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'reservations',
      id: later.id,
      data: { resource: otherRoom.id } as never,
      overrideAccess: false,
      user: member as never,
    })
    const kept = await payload.findByID({
      collection: 'reservations',
      depth: 0,
      id: later.id,
      overrideAccess: true,
    })
    expect(kept.resource).toBe(roomId)

    const byStaff = await payload.update({
      collection: 'reservations',
      id: soon.id,
      data: { status: 'cancelled' } as never,
      user: admin as never,
      overrideAccess: true,
    })
    expect(byStaff.status).toBe('cancelled')
  })

  it('tells its guest where it is, whatever the request said', async () => {
    const elsewhere = await payload.create({
      collection: 'locations',
      data: { name: `Elsewhere ${stamp}`, slug: `elsewhere-${stamp}` } as never,
      overrideAccess: true,
    })
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 524 * HOUR).toISOString(),
        location: elsewhere.id,
        startTime: new Date(Date.now() + 500 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    const read = (await payload.findByID({
      collection: 'reservations',
      id: created.id,
      depth: 1,
      overrideAccess: false,
      user: member as never,
    })) as unknown as {
      location?: { id: number | string; name: string }
      resource?: unknown
    }
    expect(read.location?.id).toBe(locationId)
    expect(read.location?.name).toBe(`House ${stamp}`)
    expect(typeof read.resource).not.toBe('object')
  })

  it('lets its coordinator cancel a stay under way, and not its guest', async () => {
    const underWay = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 22 * HOUR).toISOString(),
        startTime: new Date(Date.now() - 2 * HOUR).toISOString(),
        status: 'confirmed',
      }) as never,
      context: { skipReservationHooks: true },
      overrideAccess: true,
      user: admin as never,
    })
    await expect(
      payload.update({
        collection: 'reservations',
        id: underWay.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/status/)
    const byCoordinator = await payload.update({
      collection: 'reservations',
      id: underWay.id,
      data: { status: 'cancelled' } as never,
      overrideAccess: false,
      user: coordinator as never,
    })
    expect(byCoordinator.status).toBe('cancelled')
  })
})

describe('a stay settled outside the processor', () => {
  it('is told how to pay when its coordinator confirms it, reminded once, and never cancelled', async () => {
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-stay-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    const mailTo = async (to: string) => {
      await deliverQueuedMail(payload)
      return readdirSync(sinkDir)
        .sort()
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((mail: { to: string }) => mail.to === to) as {
        subject: string
        text: string
      }[]
    }
    try {
      // The ways to pay, as a site lists them in `waysToPay`.
      Object.assign(getPaymentOptions(payload), {
        waysToPay: [
          { handle: 'giving@example.test', method: 'zelle' },
          { method: 'check', payee: 'Example Organization' },
        ],
      })
      await payload.update({
        collection: 'stay-types',
        id: stayTypeId,
        data: {
          pricing: {
            amount: 6000,
            currency: 'usd',
            mode: 'fixed',
            paymentReminderDays: 7,
            settlement: 'on-arrival',
            unit: 'per-party',
          },
        } as never,
        overrideAccess: true,
      })
      const guest = await createUser([])
      const startTime = new Date(Date.now() + 1700 * HOUR).toISOString()
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          customer: guest.id,
          endTime: new Date(Date.now() + 1748 * HOUR).toISOString(),
          payment: {
            amountAgreed: 6000,
            currency: 'usd',
            declaredMethod: 'check',
            settlement: 'on-arrival',
          },
          startTime,
        }) as never,
        overrideAccess: true,
      })
      expect(created.payment).toMatchObject({ status: 'due' })
      // Nothing about money while a coordinator may still decline it.
      expect(await mailTo(guest.email)).toHaveLength(0)

      await payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'confirmed' } as never,
        user: coordinator as never,
        overrideAccess: true,
      })
      const confirmed = await mailTo(guest.email)
      expect(confirmed).toHaveLength(1)
      expect(confirmed[0]!.subject).toContain(`House ${stamp}`)
      expect(confirmed[0]!.text).toContain('$60.00 is still to pay')
      expect(confirmed[0]!.text).toContain(
        'Make your check payable to Example Organization.',
      )
      expect(confirmed[0]!.text).not.toContain(
        'Send by Zelle to giving@example.test.',
      )

      const jobs = await payload.find({
        collection: 'payload-jobs',
        depth: 0,
        where: {
          and: [
            { taskSlug: { equals: 'reservationRemindPayment' } },
            { 'input.id': { equals: String(created.id) } },
          ],
        },
        overrideAccess: true,
      })
      expect(jobs.docs).toHaveLength(1)
      expect(jobs.docs[0]!.input).toMatchObject({ collection: 'reservations' })
      expect(new Date(jobs.docs[0]!.waitUntil as string).getTime()).toBe(
        new Date(startTime).getTime() - 7 * 24 * HOUR,
      )

      const remind = () =>
        remindPayment({
          collection: 'reservations',
          id: String(created.id),
          links: {},
          payload,
        })
      expect(await remind()).toBe('sent')
      expect(await remind()).toBe('skipped')
      const reminded = await mailTo(guest.email)
      expect(reminded).toHaveLength(2)
      expect(reminded[1]!.subject).toContain('$60.00 to pay')
      expect(reminded[1]!.text).toContain(
        'Make your check payable to Example Organization.',
      )
      const after = await payload.findByID({
        collection: 'reservations',
        id: created.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(after.status).toBe('confirmed')
      expect(after.payment?.reminderSentAt).toBeTruthy()
    } finally {
      await payload.update({
        collection: 'stay-types',
        id: stayTypeId,
        data: { pricing: { mode: 'free' } } as never,
        overrideAccess: true,
      })
      mail.sink = previousSink
    }
  })

  it('is settled from the payments inbox, part now and the rest later', async () => {
    const guest = await createUser([])
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        customer: guest.id,
        endTime: new Date(Date.now() + 1848 * HOUR).toISOString(),
        payment: {
          amountAgreed: 6000,
          currency: 'usd',
          settlement: 'on-arrival',
        },
        startTime: new Date(Date.now() + 1800 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'payer-pairings' as never,
      data: {
        identity: `zelle:stay payer ${stamp}`,
        label: `STAY PAYER ${stamp}`,
        member: guest.id,
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ user: admin as never, payload })
    const { created: rows } = await recordIncomingPayments({
      payload,
      req,
      rows: [
        {
          amount: 4000,
          currency: 'usd',
          key: `stay-${stamp}`,
          method: 'zelle',
          payer: { name: `Stay Payer ${stamp}` },
          receivedAt: new Date().toISOString(),
        },
      ],
      source: 'test',
    })
    const payment = (await payload.findByID({
      collection: 'incoming-payments' as never,
      id: rows[0]!,
      depth: 0,
      overrideAccess: true,
    })) as unknown as IncomingPaymentRow
    const offer = await suggestAllocations({ payload, payment, req })
    expect(offer.candidates).toEqual([
      expect.objectContaining({
        // No more than arrived, though more is owing.
        amount: 4000,
        doc: String(created.id),
        kind: 'settle',
        owing: 6000,
        target: STAYS_TARGET,
      }),
    ])
    await allocateIncomingPayment({
      id: payment.id,
      member: guest.id,
      parts: [
        {
          amount: 4000,
          doc: String(created.id),
          kind: 'settle',
          target: STAYS_TARGET,
        },
      ],
      payload,
      req,
    })
    const after = await payload.findByID({
      collection: 'reservations',
      id: created.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.status).toBe('pending')
    expect(after.payment).toMatchObject({ amountPaid: 4000, status: 'due' })
    expect(after.payment?.entries?.[0]).toMatchObject({
      amount: 4000,
      method: 'zelle',
      source: 'inbox',
    })

    // The bank voids it: taken back as a returned debit, the guest told.
    const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-stay-void-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sinkDir
    try {
      expect(
        await voidIncomingPayment({
          key: `stay-${stamp}`,
          payload,
          req,
          source: 'test',
        }),
      ).toBe('raised')
      const voided = await payload.findByID({
        collection: 'reservations',
        id: created.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(voided.status).toBe('pending')
      expect(voided.payment).toMatchObject({ amountPaid: 0, status: 'due' })
      expect(voided.payment?.entries ?? []).toEqual([])
      await deliverQueuedMail(payload)
      const sent = readdirSync(sinkDir).map((file) =>
        JSON.parse(readFileSync(join(sinkDir, file), 'utf8')),
      ) as { subject: string; to: string }[]
      expect(sent.map(({ subject }) => subject)).toEqual([
        expect.stringContaining('did not go through'),
      ])
    } finally {
      mail.sink = previousSink
    }
  })

  it('refuses a save from a form opened before the inbox settled it', async () => {
    const guest = await createUser([])
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        customer: guest.id,
        endTime: new Date(Date.now() + 1948 * HOUR).toISOString(),
        payment: {
          amountAgreed: 6000,
          currency: 'usd',
          settlement: 'on-arrival',
        },
        startTime: new Date(Date.now() + 1900 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    const form = await payload.findByID({
      collection: 'reservations',
      id: created.id,
      depth: 0,
      overrideAccess: false,
      user: admin as never,
    })
    const req = await createPayloadRequest({ user: admin as never, payload })
    const { created: rows } = await recordIncomingPayments({
      payload,
      req,
      rows: [
        {
          amount: 6000,
          currency: 'usd',
          key: `stale-stay-${stamp}`,
          method: 'zelle',
          payer: { name: `Stale Stay ${stamp}` },
          receivedAt: new Date().toISOString(),
        },
      ],
      source: 'test',
    })
    await allocateIncomingPayment({
      id: rows[0]!,
      member: guest.id,
      parts: [
        {
          amount: 6000,
          doc: String(created.id),
          kind: 'settle',
          target: STAYS_TARGET,
        },
      ],
      payload,
      req,
    })
    await expect(
      payload.update({
        collection: 'reservations',
        id: created.id,
        data: form as never,
        overrideAccess: false,
        user: admin as never,
      }),
    ).rejects.toMatchObject({
      message:
        'This reservation changed since you opened it. Reload and try again.',
      status: 409,
    })
    const after = await payload.findByID({
      collection: 'reservations',
      id: created.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.payment).toMatchObject({ amountPaid: 6000, status: 'paid' })
    expect(after.payment?.entries).toHaveLength(1)
  })

  it('is not marked as reminded while its hosted guest has a phone and no address', async () => {
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        customer: null,
        endTime: new Date(Date.now() + 3524 * HOUR).toISOString(),
        guest: { name: 'No Address', phone: '+13125550176' },
        payment: {
          amountAgreed: 6000,
          currency: 'usd',
          settlement: 'on-arrival',
        },
        startTime: new Date(Date.now() + 3500 * HOUR).toISOString(),
        status: 'confirmed',
      }) as never,
      depth: 0,
      overrideAccess: true,
      user: coordinator as never,
    })
    expect(created.payment).toMatchObject({ status: 'due' })
    const remind = () =>
      remindPayment({
        collection: 'reservations',
        id: String(created.id),
        links: {},
        payload,
      })
    const stored = () =>
      payload.findByID({
        collection: 'reservations',
        id: created.id,
        depth: 0,
        overrideAccess: true,
      })
    expect(await remind()).toBe('skipped')
    expect((await stored()).payment?.reminderSentAt ?? null).toBeNull()

    // Given an address later, it is reminded, once.
    await payload.update({
      collection: 'reservations',
      id: created.id,
      data: {
        guest: {
          email: `no-address-${stamp}@example.test`,
          name: 'No Address',
        },
      } as never,
      overrideAccess: true,
      user: coordinator as never,
    })
    expect(await remind()).toBe('sent')
    expect((await stored()).payment?.reminderSentAt).toBeTruthy()
    expect(await remind()).toBe('skipped')
  })
})

describe('a hosted guest', () => {
  const guest = {
    address: {
      locality: 'Anytown',
      postalCode: '60601',
      region: 'IL',
      streetAddress: '1 Main Street',
    },
    email: `Revd.Visitor-${stamp}@Example.test`,
    honorific: 'Revd',
    name: 'Visitor',
    notes: 'Arrives by train.',
  }
  const hostedStay = (overrides: Record<string, unknown> = {}) => ({
    endTime: new Date(Date.now() + 1224 * HOUR).toISOString(),
    guest,
    resource: roomId,
    service: stayTypeId,
    startTime: new Date(Date.now() + 1200 * HOUR).toISOString(),
    status: 'pending',
    ...overrides,
  })

  it('takes a guest with no address, and refuses one given in part', async () => {
    const { address: _none, ...noAddress } = guest
    const without = await payload.create({
      collection: 'reservations',
      data: hostedStay({
        guest: noAddress,
        startTime: new Date(Date.now() + 1400 * HOUR).toISOString(),
        endTime: new Date(Date.now() + 1424 * HOUR).toISOString(),
        waiverAccepted: true,
      }) as never,
      depth: 0,
      user: coordinator as never,
      overrideAccess: true,
    })
    expect(without.guest?.address?.streetAddress ?? null).toBeNull()
    await payload.delete({
      collection: 'reservations',
      id: without.id,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'reservations',
        data: hostedStay({
          guest: { ...guest, address: { streetAddress: '1 Main Street' } },
          waiverAccepted: true,
        }) as never,
        user: coordinator as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject({
      data: {
        errors: expect.arrayContaining([
          expect.objectContaining({
            message: 'This field is required.',
            path: 'guest.address.locality',
          }),
        ]),
      },
    })
  })

  it('is booked by staff without an account, stamped with who booked and who acknowledged the waiver', async () => {
    const stay = await payload.create({
      collection: 'reservations',
      data: hostedStay({ waiverAccepted: true }) as never,
      depth: 0,
      user: coordinator as never,
      overrideAccess: true,
    })
    expect(stay.customer).toBeFalsy()
    expect(stay.guest?.email).toBe(`revd.visitor-${stamp}@example.test`)
    expect(stay.guest?.honorific).toBe('Revd')
    // The address in its parts, starting in the site's country.
    expect(stay.guest?.address).toMatchObject({
      locality: 'Anytown',
      country: 'US',
      streetAddress: '1 Main Street',
    })
    expect(stay.bookedBy).toBe(coordinator.id)
    expect(stay.waiverAcceptedBy).toBe(coordinator.id)
    expect(stay.guestCount).toBe(1)

    const confirmed = await payload.update({
      collection: 'reservations',
      id: stay.id,
      data: { status: 'confirmed' } as never,
      user: coordinator as never,
      overrideAccess: true,
    })
    expect(confirmed.status).toBe('confirmed')

    await expect(
      payload.create({
        collection: 'reservations',
        data: hostedStay({ customer: member.id }) as never,
        user: coordinator as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/one occupant/)
    // A member makes no stay through the collection, hosted or not.
    await expect(
      payload.create({
        collection: 'reservations',
        data: hostedStay({
          guest: { name: 'Sneaky' },
          startTime: new Date(Date.now() + 1300 * HOUR).toISOString(),
          endTime: new Date(Date.now() + 1324 * HOUR).toISOString(),
        }) as never,
        overrideAccess: false,
        user: member as never,
      }),
    ).rejects.toThrow(/not allowed/)
  })

  it('becomes the account’s that verifies the same email, and its contact details clear with retention', async () => {
    const stay = await payload.create({
      collection: 'reservations',
      data: hostedStay({
        endTime: new Date(Date.now() + 1424 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 1400 * HOUR).toISOString(),
      }) as never,
      user: admin as never,
      overrideAccess: true,
    })
    const account = await payload.create({
      collection: 'users',
      data: {
        email: guest.email.toLowerCase(),
        emailVerified: false,
        password: 'int-test-password-1',
        grants: [],
      } as never,
      overrideAccess: true,
    })
    let unattached = await payload.findByID({
      collection: 'reservations',
      id: stay.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(unattached.customer).toBeFalsy()

    await payload.update({
      collection: 'users',
      id: account.id,
      data: { emailVerified: true } as never,
      overrideAccess: true,
    })
    // Profile's claim, queued by the verification, links it once run.
    const { docs: claims } = await payload.find({
      collection: 'payload-jobs',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { taskSlug: { equals: 'profileClaimRecords' } },
          { completedAt: { exists: false } },
        ],
      },
    })
    for (const claim of claims) {
      await payload.jobs.runByID({ id: claim.id, overrideAccess: true })
    }
    const attached = await payload.findByID({
      collection: 'reservations',
      id: stay.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(attached.customer).toBe(account.id)

    const past = await payload.create({
      collection: 'reservations',
      data: hostedStay({
        endTime: new Date(Date.now() + 1524 * HOUR).toISOString(),
        guest: { ...guest, email: 'other@example.test' },
        startTime: new Date(Date.now() + 1500 * HOUR).toISOString(),
      }) as never,
      user: admin as never,
      overrideAccess: true,
    })
    // A booking whose write fails is left for the next run; the rest are
    // cleared.
    const update = payload.update.bind(payload)
    const failing = vi
      .spyOn(payload, 'update')
      .mockImplementation(((args: { id?: unknown }) =>
        args.id === stay.id
          ? Promise.reject(new Error('refused'))
          : update(args as never)) as never)
    let cleared: number
    try {
      cleared = await clearHostedGuestContact({
        endedBefore: new Date(Date.now() + 2000 * HOUR),
        payload,
      })
    } finally {
      failing.mockRestore()
    }
    expect(cleared).toBeGreaterThanOrEqual(1)
    expect(
      (
        await payload.findByID({
          collection: 'reservations',
          id: stay.id,
          depth: 0,
          overrideAccess: true,
        })
      ).guest?.name,
    ).toBe('Visitor')
    await clearHostedGuestContact({
      endedBefore: new Date(Date.now() + 2000 * HOUR),
      payload,
    })
    unattached = await payload.findByID({
      collection: 'reservations',
      id: past.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(unattached.guest?.name).toBe('Visitor')
    expect(unattached.guest?.email).toBeFalsy()
    expect(unattached.guest?.address?.streetAddress ?? null).toBeNull()
    expect(unattached.guest?.address?.locality ?? null).toBeNull()
    // The claimed stay keeps no guest at all: the account is the person.
    const claimed = await payload.findByID({
      collection: 'reservations',
      id: stay.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(claimed.customer).toBe(account.id)
    expect(claimed.guest?.name ?? null).toBeNull()
  })
})

/**
 * A person does what their job needs and nothing else. Asked of
 * the collections as a request meets them (`overrideAccess: false`), with
 * each of the module's roles, another module's role, and no role at all.
 */
describe('who reaches a stay', () => {
  let elsewhere: { coordinator: User; roomId: number | string }
  let here: { id: number | string }
  let there: { id: number | string }
  const asked = (user: User) => ({
    overrideAccess: false as const,
    user: user as never,
  })
  const idsSeenBy = async (user: User) =>
    (
      await payload.find({
        collection: 'reservations',
        depth: 0,
        limit: 200,
        ...asked(user),
      })
    ).docs.map((doc) => doc.id)

  beforeAll(async () => {
    const location = await payload.create({
      collection: 'locations',
      data: { name: `Annex ${stamp}`, slug: `annex-${stamp}` } as never,
      overrideAccess: true,
    })
    const coordinatorThere = await createUser(
      ['reservation:stay-coordinator'],
      {
        at: [location.id],
      },
    )
    const room = await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: location.id,
        name: `Annex room ${stamp}`,
        services: [stayTypeId],
      } as never,
      overrideAccess: true,
    })
    elsewhere = { coordinator: coordinatorThere, roomId: room.id }
    const when = {
      endTime: new Date(Date.now() + 2424 * HOUR).toISOString(),
      startTime: new Date(Date.now() + 2400 * HOUR).toISOString(),
    }
    here = await payload.create({
      collection: 'reservations',
      data: stay(when) as never,
      overrideAccess: true,
    })
    there = await payload.create({
      collection: 'reservations',
      data: stay({ ...when, resource: room.id }) as never,
      overrideAccess: true,
    })
  })

  it('takes a stay only through the request, never by a member’s create or the plugin’s own booking route', async () => {
    const when = {
      endTime: new Date(Date.now() + 3024 * HOUR).toISOString(),
      startTime: new Date(Date.now() + 3000 * HOUR).toISOString(),
    }
    // A stay asked for at no charge, with none of the request's checks
    // behind it: the price, the party, the waiver's snapshot.
    const forged = stay({
      ...when,
      payment: { amountAgreed: 0, currency: 'usd' },
    })
    await expect(
      payload.create({
        collection: 'reservations',
        data: forged as never,
        ...asked(member),
      }),
    ).rejects.toThrow(/not allowed/)
    // `payload-reserve` mounts its own public booking routes; the module's
    // request is the one way in, so they are not mounted.
    const paths = (payload.config.endpoints ?? []).map(
      (endpoint) => `${endpoint.method} ${endpoint.path}`,
    )
    expect(
      paths.filter((path) =>
        /\/reserve\/(book|cancel|hold|release)/.test(path),
      ),
    ).toEqual([])
  })

  it('shows an account its own stays, and another module’s role no more', async () => {
    const stranger = await createUser([])
    const author = await createUser(['content:author'])
    expect(await idsSeenBy(stranger)).toEqual([])
    expect(await idsSeenBy(author)).toEqual([])
    expect(await idsSeenBy(member)).toEqual(
      expect.arrayContaining([here.id, there.id]),
    )
    await expect(
      payload.update({
        collection: 'reservations',
        id: here.id,
        data: { travelNotes: 'mine now' } as never,
        ...asked(author),
      }),
    ).rejects.toThrow()
  })

  it('lets a coordinator move a stay only between rooms at their own locations', async () => {
    const getRoom = (doc: { resource?: unknown }) =>
      String(
        typeof doc.resource === 'object' && doc.resource
          ? (doc.resource as { id: unknown }).id
          : doc.resource,
      )
    const moving = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 2624 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 2600 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    // A room at another location is not theirs to give: the field is dropped.
    const refused = await payload.update({
      collection: 'reservations',
      data: { resource: elsewhere.roomId } as never,
      depth: 0,
      id: moving.id,
      ...asked(coordinator),
    })
    expect(getRoom(refused)).toBe(String(roomId))
    // Whoever looks after bookings gives any room.
    const moved = await payload.update({
      collection: 'reservations',
      data: { resource: elsewhere.roomId } as never,
      depth: 0,
      id: moving.id,
      ...asked(admin),
    })
    expect(getRoom(moved)).toBe(String(elsewhere.roomId))
  })

  it("keeps the plugin's extra rooms and the registration link out of every request", async () => {
    const own = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + 2724 * HOUR).toISOString(),
        startTime: new Date(Date.now() + 2700 * HOUR).toISOString(),
      }) as never,
      overrideAccess: true,
    })
    const item = {
      endTime: new Date(Date.now() + 2824 * HOUR).toISOString(),
      resource: elsewhere.roomId,
      service: stayTypeId,
      startTime: new Date(Date.now() + 2800 * HOUR).toISOString(),
    }
    for (const user of [member, coordinator]) {
      const kept = await payload.update({
        collection: 'reservations',
        data: { items: [item], registration: own.id } as never,
        depth: 0,
        id: own.id,
        ...asked(user),
      })
      expect(kept.items ?? []).toEqual([])
      expect(kept.registration ?? null).toBeNull()
    }
  })

  it('shows a coordinator the stays at the locations that name them, and no others', async () => {
    const seenHere = await idsSeenBy(coordinator)
    expect(seenHere).toContain(here.id)
    expect(seenHere).not.toContain(there.id)
    const seenThere = await idsSeenBy(elsewhere.coordinator)
    expect(seenThere).toContain(there.id)
    expect(seenThere).not.toContain(here.id)

    // Not theirs to change, and not theirs to confirm.
    await expect(
      payload.update({
        collection: 'reservations',
        id: there.id,
        data: { status: 'confirmed' } as never,
        ...asked(coordinator),
      }),
    ).rejects.toThrow()
    const confirmed = await payload.update({
      collection: 'reservations',
      id: there.id,
      data: { status: 'confirmed' } as never,
      ...asked(elsewhere.coordinator),
    })
    expect(confirmed.status).toBe('confirmed')

    // A grant that names no location reaches nothing.
    const unnamed = await createUser(['reservation:stay-coordinator'])
    expect(await idsSeenBy(unnamed)).toEqual([])
    // Once the grant has gone, its locations reach nothing.
    await payload.update({
      collection: 'users',
      id: elsewhere.coordinator.id,
      data: { grants: [] } as never,
      overrideAccess: true,
    })
    const lapsed = (await payload.findByID({
      collection: 'users',
      id: elsewhere.coordinator.id,
      overrideAccess: true,
    })) as User
    expect(await idsSeenBy(lapsed)).toEqual([])
  })

  it('lets a coordinator read the set-up a stay points at, and change none of it', async () => {
    const rooms = await payload.find({
      collection: 'stay-rooms',
      ...asked(coordinator),
    })
    expect(rooms.totalDocs).toBeGreaterThan(0)
    await expect(
      payload.update({
        collection: 'stay-rooms',
        id: roomId,
        data: { name: 'Renamed' } as never,
        ...asked(coordinator),
      }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'stay-rooms', ...asked(member) }),
    ).rejects.toThrow()
  })

  it('gives the desk no stay and no registration to read, and bookings every one', async () => {
    const desk = await createUser(['reservation:check-in'])
    expect(await idsSeenBy(desk)).toEqual([])
    await expect(
      payload.find({ collection: 'stay-rooms', ...asked(desk) }),
    ).rejects.toThrow()

    const bookings = await createUser(['reservation:bookings'])
    expect(await idsSeenBy(bookings)).toEqual(
      expect.arrayContaining([here.id, there.id]),
    )
    // Looks after bookings; does not set stays up.
    await expect(
      payload.update({
        collection: 'stay-types',
        id: stayTypeId,
        data: { name: 'Renamed' } as never,
        ...asked(bookings),
      }),
    ).rejects.toThrow()
    const renamed = await payload.update({
      collection: 'stay-types',
      id: stayTypeId,
      data: { name: `Weekend ${stamp}` } as never,
      ...asked(admin),
    })
    expect(renamed.id).toBe(stayTypeId)
  })
})

/** Mail written to a directory of its own, for one test to read. */
const sinkMail = () => {
  const sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-stay-cancel-'))
  const mail = getMessagingOptions(payload).mail
  const previousSink = mail.sink
  mail.sink = sinkDir
  return {
    mailTo: async (to: string) => {
      await deliverQueuedMail(payload)
      return readdirSync(sinkDir)
        .sort()
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((sent: { to: string }) => sent.to === to) as {
        subject: string
        text: string
      }[]
    },
    restore: () => {
      mail.sink = previousSink
    },
  }
}

describe('a cancelled stay', () => {
  it('tells its guest where and when, never the room, and staff the room and who cancelled', async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const guest = await createUser([])
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          customer: guest.id,
          endTime: new Date(Date.now() + 2024 * HOUR).toISOString(),
          startTime: new Date(Date.now() + 2000 * HOUR).toISOString(),
          travelNotes: 'Arriving by the evening bus',
        }) as never,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: guest as never,
      })

      const told = await mailTo(guest.email)
      expect(told).toHaveLength(1)
      expect(told[0]!.subject).toBe(`Your stay at House ${stamp} is canceled`)
      expect(told[0]!.text).not.toContain(`Room ${stamp}`)

      for (const staff of [coordinator, admin]) {
        const notice = await mailTo(staff.email)
        expect(notice, staff.email).toHaveLength(1)
        expect(notice[0]!.subject).toContain('Stay canceled')
        expect(notice[0]!.text).toContain(`Room ${stamp}`)
        expect(notice[0]!.text).toContain('Arriving by the evening bus')
        expect(notice[0]!.text).toContain('The guest')
        expect(notice[0]!.text).toContain('needs no review')
      }
    } finally {
      restore()
    }
  })

  it('tells a hosted guest in their language, and staff but not whoever cancelled it', async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const guestEmail = `hosted-stay-${stamp}@example.test`
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          customer: null,
          endTime: new Date(Date.now() + 2124 * HOUR).toISOString(),
          guest: { email: guestEmail, locale: 'es', name: 'Visitante' },
          startTime: new Date(Date.now() + 2100 * HOUR).toISOString(),
          status: 'confirmed',
        }) as never,
        depth: 0,
        overrideAccess: true,
        user: coordinator as never,
      })
      // Confirmed in their language, with the stay terms acknowledged for
      // them.
      const confirmation = await mailTo(guestEmail)
      expect(confirmation).toHaveLength(1)
      expect(confirmation[0]!.subject).toBe(
        `Su estancia en House ${stamp} está confirmada`,
      )
      expect(confirmation[0]!.text).toContain('normas de estancia')
      const confirmed = confirmation.length
      await payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: coordinator as never,
      })

      const told = (await mailTo(guestEmail)).slice(confirmed)
      expect(told).toHaveLength(1)
      expect(told[0]!.subject).toBe(
        `Su estancia en House ${stamp} está cancelada`,
      )
      expect(told[0]!.text).toContain('Nuestro personal')
      expect(await mailTo(coordinator.email)).toHaveLength(0)
      const notice = await mailTo(admin.email)
      expect(notice).toHaveLength(1)
      expect(notice[0]!.text).toContain('its room is free')
      expect(notice[0]!.text).toContain(coordinator.email)
    } finally {
      restore()
    }
  })

  it('says in the notice to staff what the cancelled stay had paid', async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          endTime: new Date(Date.now() + 2324 * HOUR).toISOString(),
          payment: {
            amountAgreed: 6000,
            currency: 'usd',
            entries: [{ amount: 4500, method: 'zelle', reference: 'Z-45' }],
            settlement: 'on-arrival',
          },
          startTime: new Date(Date.now() + 2300 * HOUR).toISOString(),
          status: 'confirmed',
        }) as never,
        depth: 0,
        overrideAccess: true,
        user: coordinator as never,
      })
      await payload.update({
        collection: 'reservations',
        id: created.id,
        data: { status: 'cancelled' } as never,
        overrideAccess: false,
        user: coordinator as never,
      })
      const notice = (await mailTo(admin.email)).filter((told) =>
        told.subject.startsWith('Stay canceled'),
      )
      expect(notice).toHaveLength(1)
      expect(notice[0]!.text).toContain('$45.00')
    } finally {
      restore()
    }
  })

  it('acknowledges a request in its guest’s language, saying nothing of money', async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const guest = (await payload.create({
        collection: 'users',
        data: {
          email: `requester-${stamp}@example.test`,
          password: 'int-test-password-1',
          preferredLocale: 'es',
          grants: [],
        } as never,
        overrideAccess: true,
      })) as unknown as User
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          customer: guest.id,
          endTime: new Date(Date.now() + 2224 * HOUR).toISOString(),
          payment: {
            amountAgreed: 6000,
            currency: 'usd',
            settlement: 'on-arrival',
          },
          startTime: new Date(Date.now() + 2200 * HOUR).toISOString(),
        }) as never,
        overrideAccess: true,
      })
      await sendStayRequestedEmails({
        guest,
        locationId,
        payload,
        reservation: created as never,
      })
      const told = await mailTo(guest.email)
      expect(told).toHaveLength(1)
      expect(told[0]!.subject).toBe(
        `Hemos recibido su solicitud de estancia en House ${stamp}`,
      )
      // Nothing of money: no amount as a mail would print it, and no sign
      // or code of its currency. Not two bare digits, which the run's own
      // stamp in an address or a house's name can hold.
      for (const locale of ['en', 'en-US', 'es', 'es-US']) {
        expect(told[0]!.text).not.toContain(formatAmount(6000, 'usd', locale))
      }
      expect(told[0]!.text).not.toMatch(/\$|USD/)
      expect(
        (await mailTo(coordinator.email)).map((sent) => sent.subject),
      ).toContainEqual(expect.stringContaining('needs review'))
    } finally {
      restore()
    }
  })
})

describe('a dispute of a stay’s payment', () => {
  it('tells the staff of stays once at each step, never the guest, and changes nothing on the stay', async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const guestEmail = `disputed-stay-${stamp}@example.test`
      const paymentIntent = `pi_stay_disputed_${stamp}`
      const created = await payload.create({
        collection: 'reservations',
        data: stay({
          customer: null,
          endTime: new Date(Date.now() + 2324 * HOUR).toISOString(),
          guest: { email: guestEmail, name: 'Paying Visitor' },
          payment: {
            amountAgreed: 4000,
            currency: 'usd',
            entries: [
              {
                amount: 4000,
                method: 'card',
                reference: paymentIntent,
                source: 'processor',
              },
            ],
          },
          startTime: new Date(Date.now() + 2300 * HOUR).toISOString(),
          status: 'confirmed',
        }) as never,
        depth: 0,
        overrideAccess: true,
        user: coordinator as never,
      })
      expect(created.payment?.status).toBe('paid')
      /** Delivers a dispute's event, Stripe holding it with `status`. */
      const dispute = async (type: string, status: string) => {
        const object = {
          amount: 4000,
          charge: `ch_${paymentIntent}`,
          currency: 'usd',
          id: `dp_${paymentIntent}`,
          payment_intent: paymentIntent,
          reason: 'product_not_received',
          status,
        }
        await REFUND_STRIPE_WEBHOOKS[`charge.dispute.${type}`]!({
          event: {
            created: 1790870400,
            data: { object },
            type: `charge.dispute.${type}`,
          } as never,
          req: await createPayloadRequest({ payload }),
          stripe: { disputes: { retrieve: async () => object } } as never,
        })
      }
      const disputed = async (to: string) =>
        (await mailTo(to)).filter((sent) => /disput/i.test(sent.subject))

      await dispute('created', 'needs_response')
      await dispute('closed', 'won')
      for (const staff of [coordinator, admin]) {
        const told = await disputed(staff.email)
        expect(
          told.map((sent) => sent.subject),
          staff.email,
        ).toEqual([
          `Payment disputed: Paying Visitor at House ${stamp}`,
          `Dispute won: Paying Visitor at House ${stamp}`,
        ])
        expect(told[0]!.text).toMatch(/disputed \$40\.00 of the \$40\.00 paid/)
        expect(told[0]!.text).toContain('product not received')
      }
      expect(await disputed(guestEmail)).toEqual([])
      const after = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: created.id,
        overrideAccess: true,
      })
      expect(after.status).toBe('confirmed')
      expect(after.payment?.status).toBe('paid')
    } finally {
      restore()
    }
  })
})

describe('the house desk', () => {
  let deskCoordinator: User
  let house: number | string
  const rooms: (number | string)[] = []
  const nextRoom = () => {
    const room = rooms.shift()
    if (room === undefined) throw new Error('the suite ran out of rooms')
    return room
  }
  const asStaff = (user: User) =>
    createPayloadRequest({ payload, user: user as never })
  const refusedWith = (status: number, key: string) => ({
    data: { refusal: { key } },
    status,
  })

  beforeAll(async () => {
    const location = await payload.create({
      collection: 'locations',
      data: {
        name: `Desk house ${stamp}`,
        slug: `desk-house-${stamp}`,
      } as never,
      overrideAccess: true,
    })
    house = location.id
    deskCoordinator = await createUser(['reservation:stay-coordinator'], {
      at: [house],
    })
    for (let index = 0; index < 16; index += 1) {
      const room = await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: house,
          name: `Desk room ${index} ${stamp}`,
          services: [stayTypeId],
        } as never,
        overrideAccess: true,
      })
      rooms.push(room.id)
    }
  })

  /** A stay at the desk's house, in a room of its own, confirmed by its coordinator unless asked otherwise. */
  const deskStay = async ({
    from,
    pending = false,
    until,
    ...overrides
  }: Record<string, unknown> & {
    from: number
    pending?: boolean
    until: number
  }) => {
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        endTime: new Date(Date.now() + until * HOUR).toISOString(),
        resource: nextRoom(),
        startTime: new Date(Date.now() + from * HOUR).toISOString(),
        ...overrides,
      }) as never,
      depth: 0,
      overrideAccess: true,
      user: admin as never,
    })
    if (pending) return created
    return payload.update({
      collection: 'reservations',
      data: { status: 'confirmed' } as never,
      depth: 0,
      id: created.id,
      overrideAccess: true,
      user: deskCoordinator as never,
    })
  }

  it("shows the house's day to its coordinators and whoever looks after bookings, and to nobody else", async () => {
    // Days on whatever clock the house keeps, whatever the hour: in before
    // today and gone before it, due today, in and leaving after it, and due
    // after it.
    const arriving = await deskStay({ from: -1, until: 20 })
    const requested = await deskStay({ from: -1, pending: true, until: 20 })
    const staying = await deskStay({ from: 26, until: 47 })
    const leaving = await deskStay({ from: -45, until: -25 })
    const later = await deskStay({ from: 50, until: 70 })
    const staff = await asStaff(deskCoordinator)
    await checkInStay(staff, staying.id)
    await checkInStay(staff, leaving.id)

    const day = await getHouseDay({ houseId: house, req: staff })
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id)
    expect(day.house.name).toBe(`Desk house ${stamp}`)
    expect(ids(day.arriving)).toEqual(
      expect.arrayContaining([String(arriving.id), String(requested.id)]),
    )
    expect(ids(day.staying)).toContain(String(staying.id))
    expect(ids(day.leaving)).toContain(String(leaving.id))
    const listed = [...day.arriving, ...day.staying, ...day.leaving]
    expect(ids(listed)).not.toContain(String(later.id))
    expect(
      day.staying.find((row) => row.id === String(staying.id))?.checkedIn,
    ).toMatchObject({ by: deskCoordinator.email })

    const houses = async (user: User) =>
      (await getHouses(await asStaff(user))).map((each) => each.id)
    expect(await houses(deskCoordinator)).toEqual([String(house)])
    expect(await houses(admin)).toEqual(
      expect.arrayContaining([String(house), String(locationId)]),
    )
    await expect(
      getHouseDay({ houseId: house, req: await asStaff(coordinator) }),
    ).rejects.toMatchObject(
      refusedWith(404, 'reservation.refusals.house.notYourHouse'),
    )
    await expect(
      getHouseStay(await asStaff(coordinator), arriving.id),
    ).rejects.toMatchObject(
      refusedWith(404, 'reservation.refusals.house.notYourHouse'),
    )
    await expect(getHouses(await asStaff(member))).rejects.toMatchObject(
      refusedWith(403, 'reservation.refusals.house.staffOnly'),
    )
  })

  it('stamps an arrival and a departure, and marks a guest who never came', async () => {
    const staff = await asStaff(deskCoordinator)
    const guest = await deskStay({ from: -2, until: 20 })
    const inGuest = await checkInStay(staff, guest.id)
    expect(inGuest.checkedInAt).toBeTruthy()
    expect(inGuest.checkedInBy).toBe(deskCoordinator.id)
    await expect(checkInStay(staff, guest.id)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.alreadyIn'),
    )
    const undone = await undoStayCheckIn(staff, guest.id)
    expect(undone.checkedInAt).toBeFalsy()
    await expect(checkOutStay(staff, guest.id)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.notIn'),
    )
    await checkInStay(staff, guest.id)
    const out = await checkOutStay(staff, guest.id)
    expect(out.status).toBe('completed')
    expect(out.checkedOutBy).toBe(deskCoordinator.id)
    await expect(checkInStay(staff, guest.id)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.closed'),
    )

    const requested = await deskStay({ from: -1, pending: true, until: 20 })
    await expect(checkInStay(staff, requested.id)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.notConfirmed'),
    )
    const notYet = await deskStay({ from: 50, until: 70 })
    await expect(recordStayNoShow(staff, notYet.id)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.notDueYet'),
    )
    const missed = await recordStayNoShow(
      staff,
      (await deskStay({ from: -1, until: 20 })).id,
    )
    expect(missed.status).toBe('no-show')

    // The panel completes a stay by its status alone; the departure is
    // stamped all the same.
    const inPanel = await deskStay({ from: -1, until: 20 })
    const completed = await payload.update({
      collection: 'reservations',
      data: { status: 'completed' } as never,
      depth: 0,
      id: inPanel.id,
      overrideAccess: true,
      user: deskCoordinator as never,
    })
    expect(completed.checkedOutAt).toBeTruthy()
    expect(completed.checkedOutBy).toBe(deskCoordinator.id)
  })

  it('takes what is owing into the stay and records the rest as a donation, in one transaction', async () => {
    const staff = await asStaff(deskCoordinator)
    const owed = {
      payment: {
        amountAgreed: 10000,
        currency: 'usd',
        settlement: 'on-arrival',
      },
    }
    const guest = await deskStay({ from: -1, until: 20, ...owed })
    const pay = (
      id: number | string,
      amount: number,
      method: 'cash' | 'check' = 'cash',
      reference?: string,
    ) => recordStayPayment({ amount, id, method, reference, req: staff })

    await expect(pay(guest.id, 4000, 'check')).rejects.toMatchObject(
      refusedWith(400, 'reservation.refusals.checkIn.checkNumberNeeded'),
    )
    const first = await pay(guest.id, 4000)
    expect(first.donation).toBe(0)
    expect(first.stay.payment?.amountPaid).toBe(4000)
    // Where no module records donations, nothing beyond what is owing is taken.
    await expect(pay(guest.id, 7000)).rejects.toMatchObject(
      refusedWith(400, 'reservation.refusals.house.moreThanOwing'),
    )

    // A night valued at $35.00 by the stay type, per party as it is priced.
    await payload.update({
      collection: 'stay-types',
      data: { nightValue: 3500 } as never,
      id: stayTypeId,
      overrideAccess: true,
    })
    const donations: CounterDonation[] = []
    const before = payload.config.custom
    try {
      registerDonationRecorder(payload.config as never, async (donation) => {
        donations.push(donation)
        return { collection: 'donations', doc: String(donations.length) }
      })
      const second = await pay(guest.id, 9000, 'check', '1042')
      expect(second.donation).toBe(3000)
      expect(second.stay.payment).toMatchObject({
        amountPaid: 10000,
        status: 'paid',
      })
      expect(donations).toHaveLength(1)
      expect(donations[0]).toMatchObject({
        amount: 3000,
        currency: 'usd',
        donor: member.id,
        givenWith: `A stay at Desk house ${stamp}`,
        givenWithValue: 3500,
        location: house,
        method: 'check',
        reference: '1042',
      })
      expect(donations[0]!.req.user).toMatchObject({ id: deskCoordinator.id })

      // Nothing owing: all of it is a donation, and the ledger is untouched.
      const third = await pay(guest.id, 2500)
      expect(third.donation).toBe(2500)
      expect(third.stay.payment?.entries).toHaveLength(2)

      // A donation that cannot be recorded takes the stay's entry back with it.
      const another = await deskStay({ from: -1, until: 20, ...owed })
      registerDonationRecorder(payload.config as never, async () => {
        throw new Error('no ledger today')
      })
      await expect(pay(another.id, 12000)).rejects.toThrow('no ledger today')
      const unchanged = await payload.findByID({
        collection: 'reservations',
        depth: 0,
        id: another.id,
        overrideAccess: true,
      })
      expect(unchanged.payment?.entries ?? []).toHaveLength(0)

      const hosted = await deskStay({
        customer: null,
        from: -1,
        guest: { email: `desk-guest-${stamp}@example.test`, name: 'Traveler' },
        until: 20,
        ...owed,
      })
      await expect(pay(hosted.id, 12000)).rejects.toMatchObject(
        refusedWith(409, 'reservation.refusals.house.donationNeedsAccount'),
      )
      expect((await pay(hosted.id, 10000)).stay.payment?.status).toBe('paid')
    } finally {
      payload.config.custom = before
    }

    const cancelled = await payload.update({
      collection: 'reservations',
      data: { status: 'cancelled' } as never,
      depth: 0,
      id: (await deskStay({ from: 5, until: 25, ...owed })).id,
      overrideAccess: true,
      user: admin as never,
    })
    await expect(pay(cancelled.id, 1000)).rejects.toMatchObject(
      refusedWith(409, 'reservation.refusals.house.noMoneyHere'),
    )
    await expect(
      recordStayPayment({
        amount: 1000,
        id: guest.id,
        method: 'cash',
        req: await asStaff(coordinator),
      }),
    ).rejects.toMatchObject(
      refusedWith(404, 'reservation.refusals.house.notYourHouse'),
    )

    const sheet = await getHouseStay(staff, guest.id)
    expect(sheet.payment.entries.map((entry) => entry.amount)).toEqual([
      4000, 6000,
    ])
    expect(sheet.payment.entries[1]).toMatchObject({
      by: deskCoordinator.email,
      method: 'check',
      reference: '1042',
    })
  })
})

describe("a confirmed stay's guest coordinator", () => {
  it("is the house's guest contact, or the coordinator the stay names", async () => {
    const { mailTo, restore } = sinkMail()
    try {
      const contactHouse = await payload.create({
        collection: 'locations',
        data: {
          guestContact: {
            email: `guests-${stamp}@example.test`,
            name: 'Guest office',
            phone: '+1 312 555 0100',
          },
          name: `Contact house ${stamp}`,
          slug: `contact-house-${stamp}`,
        } as never,
        overrideAccess: true,
      })
      const room = await payload.create({
        collection: 'stay-rooms',
        data: {
          active: true,
          location: contactHouse.id,
          name: `Contact room ${stamp}`,
          services: [stayTypeId],
        } as never,
        overrideAccess: true,
      })
      const houseCoordinator = await createUser(
        ['reservation:stay-coordinator'],
        { at: [contactHouse.id] },
      )
      const handler = await createUser(['reservation:stay-coordinator'])
      await payload.update({
        collection: 'users',
        data: {
          name: 'Handling Coordinator',
          phones: [{ number: '+1 312 555 0199' }],
        } as never,
        id: handler.id,
        overrideAccess: true,
      })
      const confirmedFor = async (
        startInHours: number,
        extra: Record<string, unknown> = {},
      ) => {
        const guest = await createUser([])
        const created = await payload.create({
          collection: 'reservations',
          data: stay({
            customer: guest.id,
            endTime: new Date(
              Date.now() + (startInHours + 24) * HOUR,
            ).toISOString(),
            resource: room.id,
            startTime: new Date(Date.now() + startInHours * HOUR).toISOString(),
            ...extra,
          }) as never,
          overrideAccess: true,
        })
        await payload.update({
          collection: 'reservations',
          data: { status: 'confirmed' } as never,
          id: created.id,
          overrideAccess: true,
          user: houseCoordinator as never,
        })
        const told = await mailTo(guest.email)
        expect(told).toHaveLength(1)
        return told[0]!.text
      }

      const byHouse = await confirmedFor(3000)
      expect(byHouse).toContain('Your guest coordinator')
      expect(byHouse).toContain('Guest office')
      expect(byHouse).toContain(`guests-${stamp}@example.test`)
      // Stored as the number it is, as a coordinator's own is.
      expect(byHouse).toContain('+13125550100')

      const byStay = await confirmedFor(3100, { coordinator: handler.id })
      expect(byStay).toContain('Handling Coordinator')
      expect(byStay).toContain(handler.email)
      expect(byStay).toContain('+13125550199')
      expect(byStay).not.toContain('Guest office')
    } finally {
      restore()
    }
  })
})

describe('hosted guests’ contact details', () => {
  it('are cleared by a daily task a year after the booking ends', async () => {
    const task = (payload.config.jobs.tasks ?? []).find(
      (candidate) => candidate.slug === 'reservationClearGuestContact',
    )
    expect(task?.schedule?.[0]?.cron).toBe('0 10 4 * * *')
    const { getReservationOptions } = await import('../../src/options')
    expect(
      getReservationOptions(payload).retention.hostedGuestContactDays,
    ).toBe(365)
    const handled = (await (
      task!.handler as (args: unknown) => Promise<{ output: unknown }>
    )({ input: {}, req: await createPayloadRequest({ payload }) })) as {
      output: { cleared: number }
    }
    expect(handled.output.cleared).toBeGreaterThanOrEqual(0)
  })
})

describe('what a stay records of its waiver and its booking', () => {
  const FORGED = '2020-01-01T00:00:00.000Z'
  const at = (hours: number) => ({
    endTime: new Date(Date.now() + (hours + 24) * HOUR).toISOString(),
    startTime: new Date(Date.now() + hours * HOUR).toISOString(),
  })

  it('keeps the moment the waiver was accepted from its member', async () => {
    const accepted = await payload.create({
      collection: 'reservations',
      data: stay(at(6000)) as never,
      depth: 0,
      overrideAccess: true,
    })
    const stamped = accepted.waiverAcceptedAt
    expect(stamped).toBeTruthy()
    const rewritten = await payload.update({
      collection: 'reservations',
      id: accepted.id,
      data: { waiverAcceptedAt: FORGED } as never,
      depth: 0,
      overrideAccess: false,
      user: member as never,
    })
    expect(rewritten.waiverAcceptedAt).toBe(stamped)

    // A stay never accepted takes no date either.
    const open = await payload.create({
      collection: 'reservations',
      data: stay({ ...at(6100), waiverAccepted: false }) as never,
      depth: 0,
      overrideAccess: true,
    })
    const dated = await payload.update({
      collection: 'reservations',
      id: open.id,
      data: { waiverAcceptedAt: FORGED } as never,
      depth: 0,
      overrideAccess: false,
      user: member as never,
    })
    expect(dated.waiverAcceptedAt ?? null).toBeNull()

    // Turning the flag on still stamps the moment.
    const before = Date.now()
    const turnedOn = await payload.update({
      collection: 'reservations',
      id: open.id,
      data: { waiverAccepted: true, waiverAcceptedAt: FORGED } as never,
      depth: 0,
      overrideAccess: false,
      user: member as never,
    })
    expect(
      new Date(turnedOn.waiverAcceptedAt!).getTime(),
    ).toBeGreaterThanOrEqual(before)
  })

  it('keeps who booked it and the waiver record from the staff member who creates it', async () => {
    const { freezeWaiver } = await import('../../src/server/waiver')
    const stayType = await payload.findByID({
      collection: 'stay-types',
      depth: 0,
      id: stayTypeId,
      overrideAccess: true,
    })
    const snapshot = await freezeWaiver(
      await createPayloadRequest({ payload }),
      stayType.waiver as number | string,
    )
    const created = await payload.create({
      collection: 'reservations',
      data: stay({
        ...at(6200),
        bookedBy: admin.id,
        waiverAccepted: false,
        waiverAcceptedAt: FORGED,
        waiverAcceptedBy: admin.id,
        waiverSnapshot: snapshot.id,
      }) as never,
      depth: 0,
      overrideAccess: false,
      user: coordinator as never,
    })
    expect({
      bookedBy: created.bookedBy,
      waiverAcceptedAt: created.waiverAcceptedAt ?? null,
      waiverAcceptedBy: created.waiverAcceptedBy ?? null,
      waiverSnapshot: created.waiverSnapshot ?? null,
    }).toEqual({
      bookedBy: coordinator.id,
      waiverAcceptedAt: null,
      waiverAcceptedBy: null,
      waiverSnapshot: null,
    })
  })
})
