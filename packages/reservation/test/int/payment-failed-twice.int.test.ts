import Stripe from 'stripe'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { placeRegistration } from '../../src/server/registration-placement'
import type { Event } from '../../src/types'

/**
 * Stripe may deliver the same event twice. A second delivery of one
 * `async_payment_failed` event, through the payment plugin's webhook route,
 * does not mail the guest "your payment did not go through" a second time.
 * A booking the `processing` marker never reached is told all the same.
 */

let payload: Payload
const stamp = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const HOUR = 60 * 60 * 1000
const SECRET = 'whsec_fake'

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

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('one failed bank debit, delivered twice', () => {
  it.each([
    ['', false, true],
    ['-queue', true, true],
    ['-unmarked', false, false],
    ['-unmarked-queue', true, false],
  ] as const)(
    'mails the guest "did not go through" once%s',
    async (suffix, failFirstQueue, marked) => {
      const run = `${stamp}${suffix}`
      const waiver = await payload.create({
        collection: 'legal-documents',
        data: {
          _status: 'published',
          body: paragraph('I take part at my own risk.'),
          effectiveDate: new Date().toISOString(),
          slug: `failed-twice-waiver-${run}`,
          title: `Failed-twice waiver ${run}`,
          type: 'other',
          version: '1.0',
        } as never,
        overrideAccess: true,
      })
      const location = await payload.create({
        collection: 'locations',
        data: {
          name: `Failed-twice hall ${run}`,
          slug: `failed-twice-hall-${run}`,
        } as never,
        overrideAccess: true,
      })
      const start = new Date(Date.now() + 2400 * HOUR)
      const event = (await payload.create({
        collection: 'events',
        data: {
          _status: 'published',
          attendance: 'any-sessions',
          location: location.id,
          pricing: { amount: 1200, mode: 'fixed', unit: 'per-party' },
          sessions: [
            {
              capacity: 5,
              endTime: new Date(start.getTime() + 2 * HOUR).toISOString(),
              label: 'Day 1',
              startTime: start.toISOString(),
            },
          ],
          slug: `failed-twice-event-${run}`,
          title: `Failed-twice event ${run}`,
          waiver: waiver.id,
        } as never,
        overrideAccess: true,
      })) as Event
      const email = `failed-twice-${run}@real.tld`
      const guest = await payload.create({
        collection: 'users',
        data: {
          email,
          familyName: 'Guest',
          givenName: 'Ada',
          grants: [],
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      const registration = await placeRegistration({
        customerId: guest.id,
        event,
        party: [],
        req: await createPayloadRequest({ user: guest as never, payload }),
        sessionIds: (event.sessions ?? []).map((session) => session.id ?? ''),
        waiverAccepted: true,
      })
      // A registration that paid part and then started a bank debit for the
      // rest: the debit is in flight. Unmarked, the event that marks it as
      // `processing` never arrived.
      await payload.update({
        collection: 'registrations',
        id: registration.id,
        data: {
          payment: {
            checkoutId: 'cs_failed_twice',
            entries: [{ amount: 500, method: 'cash' }],
            ...(marked ? { processingPaymentId: 'pi_failed_twice' } : {}),
          },
        } as never,
        overrideAccess: true,
      })
      const before = await payload.findByID({
        collection: 'registrations',
        id: registration.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(before.status).toBe('confirmed')
      expect(before.payment).toMatchObject({
        amountPaid: 500,
        processingPaymentId: marked ? 'pi_failed_twice' : null,
        status: marked ? 'processing' : 'due',
      })

      const body = JSON.stringify({
        created: 1_790_000_000,
        data: {
          object: {
            amount_total: 700,
            id: 'cs_failed_twice',
            metadata: {
              bookingCollection: 'registrations',
              bookingId: String(registration.id),
            },
            mode: 'payment',
            object: 'checkout.session',
            payment_intent: 'pi_failed_twice',
            payment_status: 'unpaid',
          },
        },
        id: `evt_failed_twice_${run}`,
        object: 'event',
        type: 'checkout.session.async_payment_failed',
      })
      const route = payload.config.endpoints.find(
        (endpoint) => endpoint.path === '/payment/webhooks/stripe',
      )!
      expect(route, 'the webhook route is mounted').toBeDefined()
      const deliver = async () => {
        const req = await createPayloadRequest({ payload })
        const signature = Stripe.webhooks.generateTestHeaderString({
          payload: body,
          secret: SECRET,
        })
        Object.assign(req, {
          headers: new Headers({ 'stripe-signature': signature }),
          text: async () => body,
        })
        const answer = (await route.handler(req as never)) as Response
        return answer.status
      }

      const sent: { subject?: string; to?: string }[] = []
      const kept = payload.sendEmail
      payload.sendEmail = (async (message: {
        subject?: string
        to?: string
      }) => {
        sent.push(message)
      }) as never
      // The mail cannot be queued on the first delivery: the route answers
      // 500, and Stripe's next delivery tells the guest.
      const queue = payload.jobs.queue.bind(payload.jobs)
      let refused = false
      const spy = vi.spyOn(payload.jobs, 'queue').mockImplementation(((
        args: Parameters<Payload['jobs']['queue']>[0],
      ) => {
        if (
          failFirstQueue &&
          !refused &&
          'queue' in args &&
          args.queue === 'mail'
        ) {
          refused = true
          throw new Error('The mail queue is not available.')
        }
        return queue(args)
      }) as never)
      try {
        if (failFirstQueue) {
          expect(await deliver(), 'a delivery whose mail was not queued').toBe(
            500,
          )
        }
        expect(await deliver(), 'first delivery').toBe(200)
        await deliverQueuedMail(payload)
        expect(await deliver(), 'second delivery of the same event').toBe(200)
        await deliverQueuedMail(payload)
      } finally {
        spy.mockRestore()
        payload.sendEmail = kept
      }
      const failedMails = sent.filter(
        (message) =>
          message.to === email &&
          /did not go through/.test(message.subject ?? ''),
      )
      expect(
        failedMails.length,
        'a first "did not go through" mail',
      ).toBeGreaterThan(0)
      expect
        .soft(failedMails.length, '"did not go through" mails for one event')
        .toBe(1)
    },
  )
})
