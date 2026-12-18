import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import { getPaymentOptions } from '@pravahaone/payload-payment'

import config from '../../dev/payload.config'
import { requestRegistrationEndpoint } from '../../src/endpoints/registration-request'
import type { Event } from '../../src/types'

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
type User = { email: string; id: number | string }
let locationId: number | string
let waiverId: number | string
let counter = 0

const createUser = async (): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `no-stripe-${stamp}-${crypto.randomUUID()}@example.test`,
      familyName: 'Member',
      givenName: 'Ada',
      grants: [],
      password: 'int-test-password-1',
    } as never,
    overrideAccess: true,
  })) as User

const paragraph = (text: string) => ({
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
            text,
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
})

const setUp = async () => {
  payload = await getPayload({ config })
  const waiver = await payload.create({
    collection: 'legal-documents',
    data: {
      _status: 'published',
      body: paragraph('I take part at my own risk.'),
      effectiveDate: new Date().toISOString(),
      slug: `no-stripe-waiver-${stamp}`,
      title: `No Stripe waiver ${stamp}`,
      type: 'other',
      version: '1.0',
    } as never,
    overrideAccess: true,
  })
  waiverId = waiver.id
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: `No Stripe hall ${stamp}`,
      selfServiceDeadlineHours: 6,
      slug: `no-stripe-hall-${stamp}`,
    } as never,
    overrideAccess: true,
  })
  locationId = location.id
}

const createEvent = async (
  sessions: { capacity?: number; end: Date; start: Date }[],
  extra: Record<string, unknown> = {},
): Promise<Event> => {
  counter += 1
  return (await payload.create({
    collection: 'events',
    data: {
      _status: 'published',
      attendance: 'any-sessions',
      checkInOpensMinutesBefore: 60 * 24 * 365,
      location: locationId,
      sessions: sessions.map((session, index) => ({
        capacity: session.capacity ?? 2,
        endTime: session.end.toISOString(),
        label: `Day ${index + 1}`,
        startTime: session.start.toISOString(),
      })),
      slug: `no-stripe-event-${stamp}-${counter}`,
      title: `No Stripe event ${stamp} ${counter}`,
      waiver: waiverId,
      ...extra,
    } as never,
    overrideAccess: true,
  })) as Event
}

/**
 * On an app that lost Stripe after an event was priced "pay now", a
 * member's request that would owe is refused (503) before anything is placed
 * or mailed, as a visitor's is; one that owes nothing is registered. The
 * processor list is emptied for the one call, as the plugin's own suite does.
 */

beforeAll(setUp)
afterAll(async () => {
  await payload.db.destroy?.()
})

describe('a member asks for a pay-now event on an app without Stripe', () => {
  it('is refused before a seat is placed or a mail is sent', async () => {
    const start = new Date(Date.now() + 2400 * HOUR)
    const event = await createEvent([
      { capacity: 5, end: new Date(start.getTime() + 2 * HOUR), start },
    ])
    await payload.update({
      collection: 'events',
      data: {
        pricing: {
          amount: 1200,
          currency: 'usd',
          mode: 'fixed',
          settlement: 'now',
          unit: 'per-party',
        },
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const member = await createUser()
    const sink = mkdtempSync(join(tmpdir(), 'no-stripe-mail-'))
    const mail = getMessagingOptions(payload).mail
    const previousSink = mail.sink
    mail.sink = sink
    const options = getPaymentOptions(payload)
    const processors = options.processors
    options.processors = []
    let status = 0
    try {
      const req = await createPayloadRequest({ payload, user: member as never })
      req.data = {
        eventId: event.id,
        party: [],
        sessionIds: (event.sessions ?? []).map((session) => session.id),
        waiverAccepted: true,
      } as never
      status = await Promise.resolve(
        requestRegistrationEndpoint.handler(req),
      ).then(
        (response) => (response as Response).status,
        (error: { status?: number }) => error.status ?? 500,
      )
    } finally {
      options.processors = processors
    }
    await deliverQueuedMail(payload)
    mail.sink = previousSink
    const mails = readdirSync(sink)
      .map(
        (file) =>
          JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
            subject: string
            to: string
          },
      )
      .filter((each) => each.to === member.email)
    const rows = await payload.find({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { event: { equals: event.id } },
          { customer: { equals: member.id } },
        ],
      },
    })

    // Precondition: the request was refused for want of Stripe.
    expect(status).toBe(503)
    expect
      .soft(
        mails.map((each) => each.subject),
        'mails sent to the member for a request that was refused',
      )
      .toEqual([])
    expect
      .soft(
        rows.docs.map((row) => (row as { status?: string }).status),
        'registrations written for the refused request',
      )
      .toEqual([])
  })

  it('is registered when the amount it chose is nothing', async () => {
    const start = new Date(Date.now() + 2400 * HOUR)
    const event = await createEvent([
      { capacity: 5, end: new Date(start.getTime() + 2 * HOUR), start },
    ])
    await payload.update({
      collection: 'events',
      data: {
        pricing: {
          currency: 'usd',
          maximum: 5000,
          minimum: 0,
          mode: 'sliding',
          settlement: 'now',
          unit: 'per-party',
        },
      } as never,
      id: event.id,
      overrideAccess: true,
    })
    const member = await createUser()
    const options = getPaymentOptions(payload)
    const processors = options.processors
    options.processors = []
    let status = 0
    try {
      const req = await createPayloadRequest({ payload, user: member as never })
      req.data = {
        chosenAmount: 0,
        eventId: event.id,
        party: [],
        sessionIds: (event.sessions ?? []).map((session) => session.id),
        waiverAccepted: true,
      } as never
      status = await Promise.resolve(
        requestRegistrationEndpoint.handler(req),
      ).then(
        (response) => (response as Response).status,
        (error: { status?: number }) => error.status ?? 500,
      )
    } finally {
      options.processors = processors
    }
    const rows = await payload.find({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { event: { equals: event.id } },
          { customer: { equals: member.id } },
        ],
      },
    })

    expect(status).toBe(201)
    // Precondition: the member holds a place and owes nothing.
    expect(rows.docs).toMatchObject([
      { payment: { amountAgreed: 0, status: 'none' }, status: 'confirmed' },
    ])
  })
})
