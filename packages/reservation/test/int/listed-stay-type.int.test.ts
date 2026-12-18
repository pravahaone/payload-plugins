import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { stayPricingEndpoint } from '../../src/endpoints/stay-pricing'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

/**
 * An event lists two stay types, "Dorm" (made first) then "Private room"
 * (made later), and leaves the bed price to the stay type. The page quotes
 * the first listed type; the bed booked with a registration is that type, at
 * that price.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
type User = { email: string; id: number | string }
let locationId: number | string

const createUser = async (): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `listed-stay-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Listed',
      grants: [],
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

const stayType = (name: string, amount: number) =>
  payload.create({
    collection: 'stay-types',
    data: {
      active: true,
      duration: 60,
      name: `${name} ${stamp}`,
      pricing: {
        amount,
        currency: 'usd',
        mode: 'fixed',
        settlement: 'on-arrival',
        unit: 'per-party-per-night',
      },
    } as never,
    overrideAccess: true,
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Listed stay house ${stamp}`,
      slug: `listed-stay-house-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
})
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('the bed price the page quotes and the one booked', () => {
  it('books the bed as the first listed stay type, at the price the page quoted', async () => {
    const dorm = await stayType('Dorm', 2000)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const privateRoom = await stayType('Private room', 6000)
    await payload.create({
      collection: 'stay-rooms',
      data: {
        active: true,
        location: locationId,
        name: `Both ${stamp}`,
        quantity: 4,
        services: [dorm.id, privateRoom.id],
      } as never,
      overrideAccess: true,
    })
    const start = Date.now() + 2400 * HOUR
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        location: locationId,
        lodging: {
          nights: 'fixed',
          offer: 'optional',
          stayTypes: [dorm.id, privateRoom.id],
        },
        sessions: [0, 1].map((index) => ({
          capacity: 5,
          endTime: new Date(start + index * DAY + 2 * HOUR).toISOString(),
          label: `Day ${index + 1}`,
          startTime: new Date(start + index * DAY).toISOString(),
        })),
        slug: `listed-stay-event-${stamp}`,
        title: `Listed stay event ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as Event
    const member = await createUser()

    // What the event page asks for: the first listed stay type's price.
    const ask = await createPayloadRequest({ user: member as never, payload })
    ask.query = { stayType: String(dorm.id) } as never
    const quoted = (await (
      (await stayPricingEndpoint.handler(ask)) as Response
    ).json()) as { pricing: { amount: number }; stayType: { id: unknown } }
    expect(quoted.stayType.id).toBe(dorm.id)
    expect(quoted.pricing.amount).toBe(2000)

    const registration = await placeRegistration({
      customerId: member.id,
      event,
      lodging: { requested: true },
      party: [],
      req: await createPayloadRequest({ user: member as never, payload }),
      sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
      waiverAccepted: true,
    })
    const stayId =
      typeof registration.reservation === 'object'
        ? registration.reservation?.id
        : registration.reservation
    expect(stayId).toBeTruthy()
    const stay = (await payload.findByID({
      collection: 'reservations',
      depth: 0,
      id: stayId!,
      overrideAccess: true,
    })) as {
      endTime: string
      payment?: { amountAgreed?: null | number }
      service: unknown
      startTime: string
    }
    const nights = Math.round(
      (Date.parse(stay.endTime) - Date.parse(stay.startTime)) / DAY,
    )
    expect(nights).toBeGreaterThan(0)
    expect({
      amountAgreed: stay.payment?.amountAgreed,
      stayType:
        stay.service === dorm.id
          ? 'Dorm'
          : stay.service === privateRoom.id
            ? 'Private room'
            : stay.service,
    }).toEqual({
      amountAgreed: nights * quoted.pricing.amount,
      stayType: 'Dorm',
    })
  })
})
