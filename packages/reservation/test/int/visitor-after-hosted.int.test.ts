import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { requestRegistrationEndpoint } from '../../src/endpoints/registration-request'
import { getBooker } from '../../src/server/booker'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event, Registration } from '../../src/types'

/**
 * Staff book a caller by phone (a hosted guest), the booking is cancelled,
 * and later the same person books online as a visitor. The visitor's
 * registration is their own, not "hosted", and the visitor is mailed that
 * they wait on the waitlist.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
type User = { email: string; id: number | string }
let admin: User
let locationId: number | string
let sinkDir: string

const createUser = async (roles: string[]): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `hosted-visitor-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Hosted',
      grants: roles.map((role) => ({ note: 'test', role })),
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

const mailTo = async (to: string) => {
  await deliverQueuedMail(payload)
  return readdirSync(sinkDir)
    .sort()
    .map(
      (file) =>
        JSON.parse(readFileSync(join(sinkDir, file), 'utf8')) as {
          subject: string
          to: string
        },
    )
    .filter((mail) => mail.to === to)
    .map((mail) => mail.subject)
}

beforeAll(async () => {
  payload = await getPayload({ config })
  sinkDir = mkdtempSync(join(tmpdir(), 'pravaha-hosted-visitor-'))
  getMessagingOptions(payload).mail.sink = sinkDir
  admin = await createUser(['reservation:administrator'])
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `Hosted visitor hall ${stamp}`,
      slug: `hosted-visitor-hall-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
})
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a visitor whose booking by phone was cancelled', () => {
  it('is the visitor’s own booking, and the visitor hears they are waitlisted', async () => {
    const start = Date.now() + 2400 * HOUR
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        location: locationId,
        sessions: [
          {
            capacity: 1,
            endTime: new Date(start + 2 * HOUR).toISOString(),
            label: 'Day 1',
            startTime: new Date(start).toISOString(),
          },
        ],
        slug: `hosted-visitor-event-${stamp}`,
        title: `Hosted visitor event ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as Event
    const sessions = (event.sessions ?? []).map((session) => ({
      endTime: session.endTime,
      session: session.id,
      startTime: session.startTime,
    }))
    const address = `hosted-visitor-caller-${stamp}@example.test`

    // Staff book the caller by phone, then it is cancelled.
    const byPhone = await payload.create({
      collection: 'registrations',
      data: {
        event: event.id,
        guest: { email: address, locale: 'en', name: 'Caller' },
        party: [],
        sessions,
        status: 'confirmed',
        waiver: { accepted: true },
      } as never,
      depth: 0,
      overrideAccess: true,
      user: admin as never,
    })
    expect(byPhone.bookedBy).toBe(admin.id)
    await payload.update({
      collection: 'registrations',
      data: { status: 'cancelled' } as never,
      id: byPhone.id,
      overrideAccess: true,
      user: admin as never,
    })

    // A member takes the only seat.
    const member = await createUser([])
    await placeRegistration({
      customerId: member.id,
      event,
      party: [],
      req: await createPayloadRequest({ payload, user: member as never }),
      sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
      waiverAccepted: true,
    })

    // The caller books online, signed out, as a visitor.
    const before = await mailTo(address)
    const req = await createPayloadRequest({ payload })
    req.data = {
      eventId: event.id,
      guest: { email: address, name: 'Caller', phone: '312 555 0100' },
      party: [],
      sessionIds: (event.sessions ?? []).map((session) => session.id),
      waiverAccepted: true,
    } as never
    const response = (await requestRegistrationEndpoint.handler(
      req,
    )) as Response
    expect(response.status).toBe(201)
    // The staff booking stays as staff left it.
    const staffs = (await payload.findByID({
      collection: 'registrations',
      depth: 0,
      id: byPhone.id,
      overrideAccess: true,
    })) as Registration
    expect({ booker: getBooker(staffs), status: staffs.status }).toEqual({
      booker: 'hosted',
      status: 'cancelled',
    })
    const [reopened] = (
      await payload.find({
        collection: 'registrations',
        depth: 0,
        overrideAccess: true,
        where: {
          and: [
            { event: { equals: event.id } },
            { 'guest.email': { equals: address } },
            { bookedBy: { exists: false } },
          ],
        },
      })
    ).docs as Registration[]
    expect(reopened?.status).toBe('waitlisted')
    const after = await mailTo(address)
    expect({
      booker: getBooker(reopened!),
      bookedBy: reopened!.bookedBy ?? null,
      newMail: after.slice(before.length),
    }).toEqual({
      booker: 'visitor',
      bookedBy: null,
      newMail: [expect.any(String)],
    })
  })

  it('tells staff of a pending visitor booking after a cancelled staff booking, as for any visitor', async () => {
    const start = Date.now() + 2600 * HOUR
    const event = (await payload.create({
      collection: 'events',
      data: {
        _status: 'published',
        location: locationId,
        pricing: {
          amount: 2000,
          currency: 'usd',
          mode: 'fixed',
          requiresStaffConfirmation: true,
          settlement: 'on-arrival',
          unit: 'per-person',
        },
        sessions: [
          {
            capacity: 5,
            endTime: new Date(start + 2 * HOUR).toISOString(),
            label: 'Day 1',
            startTime: new Date(start).toISOString(),
          },
        ],
        slug: `hosted-visitor-paid-${stamp}`,
        title: `Hosted visitor paid ${stamp}`,
      } as never,
      overrideAccess: true,
    })) as Event
    const sessionIds = (event.sessions ?? []).map((session) => session.id)
    const visit = async (address: string) => {
      const req = await createPayloadRequest({ payload })
      req.data = {
        eventId: event.id,
        guest: { email: address, name: 'Caller', phone: '312 555 0100' },
        party: [],
        sessionIds,
        waiverAccepted: true,
      } as never
      const response = (await requestRegistrationEndpoint.handler(
        req,
      )) as Response
      expect(response.status).toBe(201)
      const [placed] = (
        await payload.find({
          collection: 'registrations',
          depth: 0,
          overrideAccess: true,
          where: {
            and: [
              { event: { equals: event.id } },
              { 'guest.email': { equals: address } },
              { bookedBy: { exists: false } },
            ],
          },
        })
      ).docs as Registration[]
      return placed!
    }
    const staffMail = async () => (await mailTo(admin.email)).length

    // A visitor who never booked before: pending, and staff are told.
    let before = await staffMail()
    const fresh = await visit(`hosted-visitor-fresh-${stamp}@example.test`)
    expect(fresh.status).toBe('pending')
    const toldForFresh = (await staffMail()) - before

    // The caller staff booked by phone, cancelled, now books as a visitor.
    const address = `hosted-visitor-paid-caller-${stamp}@example.test`
    const byPhone = await payload.create({
      collection: 'registrations',
      data: {
        event: event.id,
        guest: { email: address, locale: 'en', name: 'Caller' },
        party: [],
        sessions: (event.sessions ?? []).map((session) => ({
          endTime: session.endTime,
          session: session.id,
          startTime: session.startTime,
        })),
        status: 'confirmed',
        waiver: { accepted: true },
      } as never,
      depth: 0,
      overrideAccess: true,
      user: admin as never,
    })
    await payload.update({
      collection: 'registrations',
      data: { status: 'cancelled' } as never,
      id: byPhone.id,
      overrideAccess: true,
      user: admin as never,
    })
    before = await staffMail()
    const reopened = await visit(address)
    expect(reopened.id).not.toBe(byPhone.id)
    expect(reopened.status).toBe('pending')
    const toldForReopened = (await staffMail()) - before
    expect({ toldForFresh, toldForReopened }).toEqual({
      toldForFresh: 1,
      toldForReopened: 1,
    })
  })
})
