import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import { mergeUsers } from '@pravahaone/payload-profile/account'

import config from '../../dev/payload.config'
import {
  reservationCheckoutEndpoint,
  registrationCheckoutEndpoint,
} from '../../src/endpoints/checkout'
import { guestSuggestionsEndpoint } from '../../src/endpoints/guest-suggestions'
import {
  linkedRegistrationsEndpoint,
  linkedStaysEndpoint,
} from '../../src/endpoints/linked'
import {
  notRightRegistrationEndpoint,
  notRightStayEndpoint,
} from '../../src/endpoints/not-right'
import { changeRegistrationEndpoint } from '../../src/endpoints/registration-change'
import { requestRegistrationEndpoint } from '../../src/endpoints/registration-request'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

/**
 * Related people on a booking, for registrations and stays alike, against
 * a real database with the profile's relationships as the site's
 * `relatedPeople`: the names offered to a member, and the link a guest row
 * may hold to an account, what follows from it, and the link through the
 * account's export, erasure and merge.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const HOUR = 60 * 60 * 1000

type User = { email: string; id: number | string }

/** A member with both names on file, as a booking needs. */
const createMember = async (
  givenName: string,
  extra: Record<string, unknown> = {},
): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${givenName.toLowerCase()}-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Rivera',
      givenName,
      password: 'int-test-password-1',
      ...extra,
    } as never,
    overrideAccess: true,
  })) as User

/** Whoever looks after bookings. */
const createStaff = async (): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `staff-${stamp}-${crypto.randomUUID()}@example.test`,
      grants: [{ note: 'test', role: 'reservation:administrator' }],
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

/** Staff record that `to` is `type` to `from`; the profile writes the other side. */
const relate = (from: User, to: User, type: string) =>
  payload.update({
    collection: 'users',
    data: { relationships: [{ relatedUser: to.id, type }] } as never,
    id: from.id,
    overrideAccess: true,
  })

/** Staff end every relationship `from` has; the profile ends the other side. */
const unrelate = (from: User) =>
  payload.update({
    collection: 'users',
    data: { relationships: [] } as never,
    id: from.id,
    overrideAccess: true,
  })

/** The accounts a booking's guest rows link to, as stored. */
const linksOn = async (
  collection: 'reservations' | 'registrations',
  id: number | string,
) =>
  (
    (
      (await payload.findByID({
        collection,
        depth: 0,
        id,
        overrideAccess: true,
      })) as { party?: { account?: unknown }[] }
    ).party ?? []
  ).map((row) => row.account ?? null)

/** A member's request for a place at `event`, as the form sends it. */
const requestPlace = async (
  user: null | User,
  event: Event,
  party: Record<string, unknown>[],
) =>
  call(requestRegistrationEndpoint, {
    body: {
      eventId: event.id,
      ...(user
        ? {}
        : {
            guest: {
              email: `visitor-${crypto.randomUUID()}@example.test`,
              name: 'Val Visitor',
            },
          }),
      locale: 'en',
      lodging: { requested: false },
      party,
      sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
      waiverAccepted: true,
    },
    user,
  })

let locationId: number | string
let roomId: number | string
let stayTypeId: number | string
let counter = 0

/** A published event at the test location, far enough ahead to change. */
const createEvent = async (): Promise<Event> => {
  counter += 1
  const start = new Date(Date.now() + (500 + counter * 24) * HOUR)
  return payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      location: locationId,
      sessions: [
        {
          capacity: 20,
          endTime: new Date(start.getTime() + 2 * HOUR).toISOString(),
          startTime: start.toISOString(),
        },
      ],
      slug: `related-${stamp}-${counter}`,
      title: `Related ${stamp} ${counter}`,
    } as never,
    overrideAccess: true,
  }) as Promise<Event>
}

/** `user`'s registration for `event` with `party`, as the request places it. */
const register = async (
  user: User,
  event: Event,
  party: Record<string, unknown>[] = [],
) =>
  placeRegistration({
    customerId: user.id,
    event,
    party: party as never,
    req: await createPayloadRequest({ payload, user: user as never }),
    sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
    waiverAccepted: true,
  })

/** `user`'s stay with `party`, placed as the request endpoint places it. */
const bookStay = (user: User, party: Record<string, unknown>[] = []) => {
  counter += 1
  const start = Date.now() + (2000 + counter * 72) * HOUR
  return payload.create({
    collection: 'reservations',
    data: {
      customer: user.id,
      endTime: new Date(start + 24 * HOUR).toISOString(),
      party,
      resource: roomId,
      service: stayTypeId,
      startTime: new Date(start).toISOString(),
      status: 'pending',
    } as never,
    depth: 0,
    overrideAccess: true,
    user: user as never,
  })
}

/** Call an endpoint handler the way the REST router would. */
const call = async (
  endpoint: { handler: (req: never) => Promise<Response> | Response },
  {
    body,
    query,
    routeParams,
    user,
  }: {
    body?: unknown
    query?: Record<string, unknown>
    routeParams?: Record<string, string>
    user: null | User
  },
) => {
  const req = await createPayloadRequest({
    payload,
    user: (user ?? undefined) as never,
  })
  req.data = body as never
  req.query = { ...req.query, ...query }
  req.routeParams = routeParams ?? {}
  try {
    const response = await endpoint.handler(req as never)
    return { body: await response.json(), status: response.status }
  } catch (error) {
    return {
      body: null,
      refusal: (error as { data?: { refusal?: { key: string } } }).data
        ?.refusal,
      status: (error as { status?: number }).status ?? 500,
    }
  }
}

let sinkDir: string

/** The messages sent to `to`, once the queue is delivered. */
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

beforeAll(async () => {
  payload = await getPayload({ config })
  sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-related-people-'))
  getMessagingOptions(payload).mail.sink = sinkDir
  const location = await payload.create({
    collection: 'locations',
    data: { name: `Lodge ${stamp}`, slug: `lodge-${stamp}` } as never,
    overrideAccess: true,
  })
  locationId = location.id
  const stayType = await payload.create({
    collection: 'stay-types',
    data: { active: true, duration: 60, name: `Night ${stamp}` } as never,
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

describe('suggested names', () => {
  it('offers related people, then names from earlier bookings, newest first and once each', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    await register(ana, await createEvent(), [
      { ageGroup: 'minor', gender: 'female', name: 'Mia Rivera' },
      { ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    await bookStay(ana, [
      { ageGroup: 'adult', gender: 'male', name: 'Leo Rivera' },
      { ageGroup: 'minor', gender: 'female', name: ' mia  rivera ' },
    ])

    const { body, status } = await call(guestSuggestionsEndpoint, {
      user: ana,
    })
    expect(status).toBe(200)
    expect(body.people).toEqual([
      // The related account keeps its link and takes what was last given.
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'adult', gender: 'male', name: 'Leo Rivera' },
      { ageGroup: 'minor', gender: 'female', name: 'mia  rivera' },
    ])
  })

  it('offers both related people the other: the relationship works both ways', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'parent')
    const { body } = await call(guestSuggestionsEndpoint, { user: ravi })
    expect(body.people).toEqual([{ account: ana.id, name: 'Ana Rivera' }])
  })

  it("never offers a staff-only relationship, or another member's names", async () => {
    const ana = await createMember('Ana')
    const colleague = await createMember('Cole')
    await relate(ana, colleague, 'colleague')
    const other = await createMember('Omar')
    await register(other, await createEvent(), [
      { ageGroup: 'adult', name: 'Someone Else' },
    ])
    const { body } = await call(guestSuggestionsEndpoint, { user: ana })
    expect(body.people).toEqual([])
  })

  it('offers a visitor nothing', async () => {
    const { body, status } = await call(guestSuggestionsEndpoint, {
      user: null,
    })
    expect(status).toBe(200)
    expect(body.people).toEqual([])
  })
})

describe('the link to an account', () => {
  it("is kept on a registration's and a stay's row when the member picked a related person", async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'minor', name: 'Mia Rivera' },
    ])
    expect(placed.status).toBe(201)
    expect(await linksOn('registrations', placed.body.id)).toEqual([
      ravi.id,
      null,
    ])

    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    expect(await linksOn('reservations', stay.id)).toEqual([ravi.id])
  })

  it('refuses an account the site does not name as related, for a registration and a stay', async () => {
    const ana = await createMember('Ana')
    const stranger = await createMember('Sam')
    const refused = await requestPlace(ana, await createEvent(), [
      { account: stranger.id, ageGroup: 'adult', name: 'Sam Rivera' },
    ])
    expect(refused.status).toBe(403)
    expect(refused.refusal?.key).toBe('reservation.refusals.notRelated')
    await expect(
      bookStay(ana, [
        { account: stranger.id, ageGroup: 'adult', name: 'Sam Rivera' },
      ]),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('refuses the member as their own guest', async () => {
    const ana = await createMember('Ana')
    const refused = await requestPlace(ana, await createEvent(), [
      { account: ana.id, ageGroup: 'adult', name: 'Ana Rivera' },
    ])
    expect(refused.status).toBe(400)
    expect(refused.refusal?.key).toBe('reservation.refusals.linkedYourself')
  })

  it('is never taken from a visitor', async () => {
    const ravi = await createMember('Ravi')
    const event = await createEvent()
    const placed = await requestPlace(null, event, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    expect(placed.status).toBe(201)
    // A visitor's answer names nothing: the event's one registration is theirs.
    const visitor = await payload.findOne({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
      where: { event: { equals: event.id } },
    })
    expect(await linksOn('registrations', visitor!.id)).toEqual([null])
  })

  it('is set and cleared by staff in the panel', async () => {
    const staff = await createStaff()
    const ana = await createMember('Ana')
    const sam = await createMember('Sam')
    const { id } = await register(ana, await createEvent(), [
      { ageGroup: 'adult', name: 'Sam Rivera' },
    ])
    const rows = async () =>
      (
        (await payload.findByID({
          collection: 'registrations',
          depth: 0,
          id,
          overrideAccess: true,
        })) as { party: Record<string, unknown>[] }
      ).party
    for (const account of [sam.id, null]) {
      await payload.update({
        collection: 'registrations',
        data: {
          party: (await rows()).map((row) => ({ ...row, account })),
        } as never,
        id,
        overrideAccess: false,
        user: staff as never,
      })
      expect(await linksOn('registrations', id)).toEqual([account])
    }

    const stay = await bookStay(ana, [
      { ageGroup: 'adult', name: 'Sam Rivera' },
    ])
    await payload.update({
      collection: 'reservations',
      data: {
        party: [{ account: sam.id, ageGroup: 'adult', name: 'Sam Rivera' }],
      } as never,
      id: stay.id,
      overrideAccess: false,
      user: staff as never,
    })
    expect(await linksOn('reservations', stay.id)).toEqual([sam.id])
  })

  it('stays after the relationship ends, and no new one is made', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'sibling')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    await unrelate(ana)

    // The booking changes again, its linked row sent back by its id.
    const [row] = (
      (await payload.findByID({
        collection: 'registrations',
        depth: 0,
        id: placed.body.id,
        overrideAccess: true,
      })) as { party: { id: string }[] }
    ).party
    const changed = await call(changeRegistrationEndpoint, {
      body: {
        party: [
          { ageGroup: 'adult', id: row!.id, name: 'Ravi Rivera' },
          { ageGroup: 'minor', name: 'Mia Rivera' },
        ],
      },
      routeParams: { id: String(placed.body.id) },
      user: ana,
    })
    expect(changed.status).toBe(200)
    expect(await linksOn('registrations', placed.body.id)).toEqual([
      ravi.id,
      null,
    ])
    await payload.update({
      collection: 'reservations',
      data: { travelNotes: 'Arriving late.' } as never,
      id: stay.id,
      overrideAccess: false,
      user: ana as never,
    })
    expect(await linksOn('reservations', stay.id)).toEqual([ravi.id])

    const refused = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    expect(refused.refusal?.key).toBe('reservation.refusals.notRelated')
  })
})

describe('what follows from a link', () => {
  it('mails the linked person once, in their language, for a registration and a stay', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi', { preferredLocale: 'es' })
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const [row] = (
      (await payload.findByID({
        collection: 'registrations',
        depth: 0,
        id: placed.body.id,
        overrideAccess: true,
      })) as { party: { id: string }[] }
    ).party
    // A later change keeps the link and sends nothing more.
    await call(changeRegistrationEndpoint, {
      body: {
        party: [
          { ageGroup: 'adult', id: row!.id, name: 'Ravi Rivera' },
          { ageGroup: 'minor', name: 'Mia Rivera' },
        ],
      },
      routeParams: { id: String(placed.body.id) },
      user: ana,
    })
    await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])

    const told = (await mailTo(ravi.email)).filter((mail) =>
      mail.subject.startsWith('Ana Rivera'),
    )
    expect(told.map((mail) => mail.subject)).toEqual([
      expect.stringContaining('le inscribió en'),
      expect.stringContaining('reservó una estancia para usted'),
    ])
    expect(told[0]!.text).toContain(
      'Las personas relacionadas con usted pueden inscribirle en eventos.',
    )
  })

  it('sends nothing to a restricted account', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'children')
    await payload.update({
      collection: 'users',
      data: { minorRestrictedAt: new Date().toISOString() } as never,
      id: ravi.id,
      overrideAccess: true,
    })
    await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'minor', name: 'Ravi Rivera' },
    ])
    expect(
      (await mailTo(ravi.email)).filter((mail) =>
        mail.subject.startsWith('Ana Rivera'),
      ),
    ).toEqual([])
  })

  it('shows the linked person the booking, their own row and who made it, and nothing else', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'minor', name: 'Mia Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'minor', name: 'Mia Rivera' },
    ])

    for (const [endpoint, collection, id, place] of [
      [linkedRegistrationsEndpoint, 'registrations', placed.body.id, 'event'],
      [linkedStaysEndpoint, 'reservations', stay.id, 'location'],
    ] as const) {
      const { body, status } = await call(endpoint, { user: ravi })
      expect(status).toBe(200)
      const docs = (body as { docs: Record<string, unknown>[] }).docs
      expect(docs.map((doc) => doc.id)).toEqual([id])
      const seen = docs[0]!
      expect(Object.keys(seen).sort()).toEqual(
        [
          'endTime',
          'id',
          'party',
          'registeredBy',
          'startTime',
          'status',
          place,
          ...(collection === 'registrations' ? ['sessions'] : []),
        ].sort(),
      )
      expect(seen.startTime).toEqual(expect.any(String))
      expect(seen.status).toEqual(expect.any(String))
      expect(seen.registeredBy).toBe('Ana Rivera')
      expect(seen.party).toEqual([
        {
          account: ravi.id,
          ageGroup: 'adult',
          gender: '',
          id: expect.any(String),
          name: 'Ravi Rivera',
          ...(collection === 'registrations' ? { needsBed: false } : {}),
        },
      ])
      const house = {
        id: locationId,
        name: `Lodge ${stamp}`,
        timezone: expect.any(String),
      }
      if (collection === 'registrations') {
        expect(seen.event).toEqual({
          id: expect.anything(),
          location: house,
          title: expect.stringMatching(new RegExp(`^Related ${stamp} `)),
        })
        expect(seen.sessions).toEqual([
          {
            endTime: expect.any(String),
            firstDay: null,
            label: null,
            lastDay: null,
            session: expect.any(String),
            startTime: expect.any(String),
          },
        ])
      } else {
        expect(seen.location).toEqual(house)
      }
      // The collection's own read does not let them in.
      const { totalDocs } = await payload.find({
        collection,
        depth: 0,
        overrideAccess: false,
        user: ravi as never,
        where: { 'party.account': { equals: ravi.id } },
      })
      expect(totalDocs).toBe(0)
      await expect(
        payload.findByID({
          collection,
          depth: 0,
          id,
          overrideAccess: false,
          user: ravi as never,
        }),
      ).rejects.toThrow()
      // The member who made it reads it whole.
      const whole = (await payload.findByID({
        collection,
        depth: 0,
        id,
        overrideAccess: false,
        user: ana as never,
      })) as unknown as { party: unknown[] }
      expect(whole.party).toHaveLength(2)
    }
    // A booking of their own is not among those they are linked to, even
    // where a row of its party names them. A stay's party is changed in
    // place; a registration's changes only through its change endpoint.
    await payload.update({
      collection: 'reservations',
      data: {
        party: [
          { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
          { account: ana.id, ageGroup: 'adult', name: 'Ana Rivera' },
        ],
      } as never,
      id: stay.id,
      overrideAccess: true,
    })
    expect(await linksOn('reservations', stay.id)).toContain(ana.id)
    const own = await call(linkedStaysEndpoint, { user: ana })
    expect((own.body as { docs: unknown[] }).docs).toEqual([])
    // A visitor is asked to sign in.
    expect(
      (await call(linkedRegistrationsEndpoint, { user: null })).status,
    ).toBe(401)
  })

  it('keeps a linked person from finding what the view hides by asking', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'minor', name: 'Mia Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    await payload.update({
      collection: 'reservations',
      data: { travelNotes: 'Arriving by the late train' } as never,
      id: stay.id,
      overrideAccess: true,
    })

    for (const [collection, id, field] of [
      ['registrations', placed.body.id, 'checkInCode'],
      ['registrations', placed.body.id, 'payment.amountAgreed'],
      ['reservations', stay.id, 'travelNotes'],
      ['reservations', stay.id, 'payment.amountAgreed'],
    ] as const) {
      const whole = (await payload.findByID({
        collection,
        depth: 0,
        id,
        overrideAccess: true,
      })) as unknown as Record<string, unknown>
      const value = field
        .split('.')
        .reduce<unknown>(
          (at, key) => (at as Record<string, unknown> | undefined)?.[key],
          whole,
        )
      // Asking with the true value finds nothing, as a wrong one would.
      const found = await payload
        .find({
          collection,
          depth: 0,
          overrideAccess: false,
          user: ravi as never,
          where: {
            and: [{ id: { equals: id } }, { [field]: { equals: value } }],
          },
        })
        .then(
          ({ totalDocs }) => totalDocs,
          () => 0,
        )
      expect.soft(found, `${collection}.${field} answers to a question`).toBe(0)
    }
    // The linked view takes no question: a `where` or a `sort` the caller
    // sends changes nothing in the answer.
    for (const [endpoint, field] of [
      [linkedRegistrationsEndpoint, 'checkInCode'],
      [linkedStaysEndpoint, 'travelNotes'],
    ] as const) {
      const plain = await call(endpoint, { user: ravi })
      const asked = await call(endpoint, {
        query: {
          sort: field,
          where: { [field]: { equals: 'no such value' } },
        },
        user: ravi,
      })
      expect(asked).toEqual(plain)
      expect((plain.body as { docs: unknown[] }).docs).toHaveLength(1)
    }
  })

  it('lets only the member who booked, or staff, change it: the linked person is refused everywhere', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const id = String(placed.body.id)
    const asRavi = { overrideAccess: false, user: ravi as never }

    for (const [collection, bookingId] of [
      ['registrations', id],
      ['reservations', String(stay.id)],
    ] as const) {
      // Cancel, remove the link, change the party, delete.
      await expect(
        payload.update({
          collection,
          data: { status: 'cancelled' } as never,
          id: bookingId,
          ...asRavi,
        }),
        `${collection}: cancel`,
      ).rejects.toThrow()
      await expect(
        payload.update({
          collection,
          data: {
            party: [{ ageGroup: 'adult', name: 'Ravi Rivera' }],
          } as never,
          id: bookingId,
          ...asRavi,
        }),
        `${collection}: remove the link`,
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection, id: bookingId, ...asRavi }),
        `${collection}: delete`,
      ).rejects.toThrow()
      expect(await linksOn(collection, bookingId)).toEqual([ravi.id])
    }
    const changed = await call(changeRegistrationEndpoint, {
      body: { party: [] },
      routeParams: { id },
      user: ravi,
    })
    expect(changed.status).toBe(404)
    for (const endpoint of [
      registrationCheckoutEndpoint,
      reservationCheckoutEndpoint,
    ]) {
      const paid = await call(endpoint, {
        body: {},
        routeParams: {
          id: endpoint === registrationCheckoutEndpoint ? id : String(stay.id),
        },
        user: ravi,
      })
      expect(paid.status).toBeGreaterThanOrEqual(400)
    }
    expect(await linksOn('registrations', id)).toEqual([ravi.id])
    const kept = await payload.findByID({
      collection: 'registrations',
      depth: 0,
      id,
      overrideAccess: true,
    })
    expect(kept.status).not.toBe('cancelled')
  })

  it('tells staff when the linked person says it is not right, and changes nothing', async () => {
    const staff = await createStaff()
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'sibling')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    for (const [endpoint, collection, id] of [
      [notRightRegistrationEndpoint, 'registrations', String(placed.body.id)],
      [notRightStayEndpoint, 'reservations', String(stay.id)],
    ] as const) {
      const before = await payload.findByID({
        collection,
        depth: 0,
        id,
        overrideAccess: true,
      })
      const reported = await call(endpoint, { routeParams: { id }, user: ravi })
      expect(reported).toMatchObject({ body: { reported: true }, status: 200 })
      // Said again the same day: answered the same, and staff are not told twice.
      expect(
        await call(endpoint, { routeParams: { id }, user: ravi }),
      ).toMatchObject({ body: { reported: true }, status: 200 })
      // Only the linked guest may say so.
      for (const other of [ana, await createMember('Omar'), null]) {
        const refused = await call(endpoint, {
          routeParams: { id },
          user: other,
        })
        expect(refused.status).toBe(other ? 404 : 401)
      }
      // The report takes the booking's row lock, which moves only its
      // `updatedAt`.
      expect(
        await payload.findByID({
          collection,
          depth: 0,
          id,
          overrideAccess: true,
        }),
      ).toEqual({ ...before, updatedAt: expect.any(String) })
    }
    const reports = (await mailTo(staff.email)).filter((mail) =>
      mail.subject.startsWith('A guest says a booking is not right'),
    )
    expect(reports).toHaveLength(2)
    expect(reports[0]!.text).toContain('Ravi Rivera')
    expect(reports[0]!.text).toContain('Ana Rivera')
  })

  /**
   * A booking of Ana's that links Ravi, a staff member who is told of it,
   * and the linked guest saying `count` times at once that it is not right,
   * while each read of the key-value store's collection is slow, so the
   * reports overlap on any machine. Reports that wait on each other for
   * good are answered by nothing within half a minute.
   */
  const reportIncorrectBookings = async ({
    count = 3,
    lastReportedAt,
  }: { count?: number; lastReportedAt?: number } = {}) => {
    const staff = await createStaff()
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'sibling')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const id = String(placed.body.id)
    if (lastReportedAt !== undefined) {
      await payload.kv.set(
        `reservation:not-right:registrations:${id}:${ravi.id}`,
        {
          at: lastReportedAt,
        },
      )
    }
    const db = payload.db as { findOne: (args: never) => Promise<unknown> }
    const read = db.findOne
    const kvSlug = (payload.kv as unknown as { collectionSlug: string })
      .collectionSlug
    db.findOne = async (args) => {
      const value = await read.call(db, args)
      if ((args as { collection: string }).collection === kvSlug) {
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      return value
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let answers: Awaited<ReturnType<typeof call>>[] | 'no answer'
    try {
      answers = await Promise.race([
        Promise.all(
          Array.from({ length: count }, () =>
            call(notRightRegistrationEndpoint, {
              routeParams: { id },
              user: ravi,
            }),
          ),
        ),
        new Promise<'no answer'>((resolve) => {
          timer = setTimeout(() => resolve('no answer'), 30_000)
        }),
      ])
    } finally {
      clearTimeout(timer)
      db.findOne = read
    }
    expect(answers).not.toBe('no answer')
    const reports = (await mailTo(staff.email)).filter((mail) =>
      mail.subject.startsWith('A guest says a booking is not right'),
    )
    return {
      reports,
      statuses: (answers as Awaited<ReturnType<typeof call>>[]).map(
        (answer) => answer.status,
      ),
    }
  }

  it('answers a linked guest who says it three times at once the same, the first time', async () => {
    const { reports, statuses } = await reportIncorrectBookings()
    expect(statuses).toEqual([200, 200, 200])
    expect(reports).toHaveLength(1)
  })

  it('tells staff once a day, however many times the linked guest says it at once', async () => {
    const { reports, statuses } = await reportIncorrectBookings({
      lastReportedAt: 0,
    })
    expect(statuses).toEqual([200, 200, 200])
    expect(reports).toHaveLength(1)
  })

  it('tells staff once when a dozen reports arrive at once, and answers them all', async () => {
    // More than the database pool's connections, every one waiting on the
    // same booking.
    const { reports, statuses } = await reportIncorrectBookings({
      count: 12,
      lastReportedAt: 0,
    })
    expect(statuses).toEqual(Array.from({ length: 12 }, () => 200))
    expect(reports).toHaveLength(1)
  })
})

describe("the link through an account's life", () => {
  it("gives the linked person's data export the bookings as they may see them, and nothing more", async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'parent')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
      { ageGroup: 'minor', name: 'Mia Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const exportData = payload.collections.users!.config.endpoints
      ? (
          payload.collections.users!.config.endpoints as {
            handler: (req: never) => Promise<Response>
            path: string
          }[]
        ).find((endpoint) => endpoint.path === '/export-data')!
      : undefined
    const req = await createPayloadRequest({ payload, user: ravi as never })
    const { records } = (await (
      await exportData!.handler(req as never)
    ).json()) as { records: Record<string, Record<string, unknown>[]> }
    for (const [collection, id] of [
      ['registrations', placed.body.id],
      ['reservations', stay.id],
    ] as const) {
      // Whatever the export holds of these bookings is the linked view.
      for (const kept of records[collection] ?? []) {
        expect(kept).not.toHaveProperty('payment')
        expect(kept).not.toHaveProperty('customer')
        expect(kept.party).toHaveLength(1)
      }
      // The party's account field names the reader an export uses in
      // place of the collection's read, which leaves these bookings out.
      const party = payload.collections[
        collection
      ]!.config.flattenedFields.find((field) => field.name === 'party') as {
        flattenedFields: { custom?: unknown; name: string }[]
      }
      const account = party.flattenedFields.find(
        (field) => field.name === 'account',
      )!
      const exportWith = (
        account.custom as {
          exportWith: (args: {
            req: unknown
            userId: number | string
          }) => Promise<Record<string, unknown>[]>
        }
      ).exportWith
      const kept = await exportWith({ req, userId: ravi.id })
      expect(kept.map((doc) => doc.id)).toEqual([id])
      expect(kept[0]!.registeredBy).toBe('Ana Rivera')
      expect(kept[0]!.party).toHaveLength(1)
      expect(kept[0]).not.toHaveProperty('payment')
    }
  })

  it('is cleared when the linked account is erased, the row keeping its name', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    await relate(ana, ravi, 'spouse')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id: ravi.id,
      overrideAccess: true,
    })
    for (const [collection, id] of [
      ['registrations', placed.body.id],
      ['reservations', stay.id],
    ] as const) {
      const kept = (await payload.findByID({
        collection,
        depth: 0,
        id,
        overrideAccess: true,
      })) as unknown as { party: { account?: unknown; name: string }[] }
      expect(kept.party).toEqual([
        expect.objectContaining({ account: null, name: 'Ravi Rivera' }),
      ])
    }
  })

  it('moves to the account that survives a merge', async () => {
    const ana = await createMember('Ana')
    const ravi = await createMember('Ravi')
    const raviToo = await createMember('Ravi')
    await relate(ana, ravi, 'sibling')
    const placed = await requestPlace(ana, await createEvent(), [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    const stay = await bookStay(ana, [
      { account: ravi.id, ageGroup: 'adult', name: 'Ravi Rivera' },
    ])
    await mergeUsers({
      loserId: String(ravi.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(raviToo.id),
    })
    expect(await linksOn('registrations', placed.body.id)).toEqual([raviToo.id])
    expect(await linksOn('reservations', stay.id)).toEqual([raviToo.id])
  })
})
