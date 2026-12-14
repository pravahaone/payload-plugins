import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { mainLocationOf } from '@pravahaone/payload-location'
import { messagingOptions } from '@pravahaone/payload-messaging/server'
import {
  allocationTargetsOf,
  paymentOptions,
} from '@pravahaone/payload-payment'
import { stripeWebhooksOf } from '@pravahaone/payload-payment/stripe'

import config from '../../dev/standalone.config'
import { createCheckoutEndpoint } from '../../src/endpoints/create-checkout'
import { donationLetterEndpoints } from '../../src/endpoints/letter'
import { donationVerifyEndpoint } from '../../src/endpoints/verify'
import { giftYearOf } from '../../src/lib/gift-zone'
import { donationOptions } from '../../src/options'

/**
 * The plugin in a site that is not Pravaha: no registry on the config, the
 * site's slugs and path held, the collection overridden, the processor's
 * events and the inbox target registered with the payment plugin, no
 * global of its own, and nothing registered with a platform that is not
 * there.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
  if (!(await mainLocationOf(payload))) {
    const stamp = Date.now().toString(36)
    await payload.create({
      collection: 'locations',
      data: {
        name: `Main ${stamp}`,
        slug: `main-${stamp}`,
        timeZone: 'America/Chicago',
      } as never,
      overrideAccess: true,
    })
  }
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('donationPlugin() without pravaha()', () => {
  it('boots with no registry on the config', () => {
    expect(payload.config.custom?.pravaha).toBeUndefined()
  })

  it('holds the app’s options, and the app’s permissions answer', () => {
    const options = donationOptions(payload)
    expect(options.accountPath).toBe('/me/giving')
    expect(options.slugs.users).toBe('accounts')
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    expect(options.access.manageDonations(asking({ id: 1 }))).toBe(true)
    expect(options.access.manageDonations(asking(null))).toBe(false)
  })

  it('installs its collections as the app would have them', () => {
    const donations = payload.collections.donations!.config
    expect(donations.admin.group).toBe('Standalone')
    expect(
      donations.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'appField',
      ),
    ).toBe(true)
    const donor = donations.fields.find(
      (field) => fieldAffectsData(field) && field.name === 'donor',
    )
    expect(donor && 'relationTo' in donor ? donor.relationTo : null).toBe(
      'accounts',
    )
  })

  it('registers with the payment plugin, and adds the ways to give', () => {
    expect(stripeWebhooksOf(payload).map((entry) => entry.owner)).toContain(
      'donation',
    )
    expect(allocationTargetsOf(payload).map((target) => target.key)).toContain(
      'donation.donations',
    )
    const instructions = payload.globals.config.find(
      (global) => global.slug === 'payment-instructions',
    )!
    expect(
      instructions.fields.some(
        (field) => fieldAffectsData(field) && field.name === 'givingWays',
      ),
    ).toBe(true)
  })
})

describe('a guest’s gift in an app with no accounts of Pravaha’s', () => {
  it('records it under the address Stripe took, and receipts it there', async () => {
    const stamp = Date.now().toString(36)
    const sink = mkdtempSync(join(tmpdir(), 'donation-standalone-'))
    messagingOptions(payload).mail.sink = sink
    const address = `guest-${stamp}@example.test`
    const handlers = stripeWebhooksOf(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2500,
            currency: 'usd',
            customer_details: { email: address, name: 'Gail Guest' },
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_standalone_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: {
        paymentIntents: {
          retrieve: async (id: string) => ({
            id,
            latest_charge: {
              created: 1_700_000_000,
              id: `ch_${id}`,
              payment_method_details: { type: 'card' },
            },
          }),
        },
      } as never,
    })
    const [gift] = (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: { externalReference: { equals: `pi_standalone_${stamp}` } },
      })
    ).docs
    expect(gift).toMatchObject({
      email: address,
      name: 'Gail Guest',
      receiptSent: false,
    })
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: gift!.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ receiptSent: true })
    const sent = readdirSync(sink).map(
      (file) =>
        JSON.parse(readFileSync(join(sink, file), 'utf8')) as { to: string },
    )
    expect(sent.map((mail) => mail.to)).toEqual([address])
  })
})

describe('a signed-in donor whose app’s accounts carry no public id', () => {
  it('checks out as the account’s customer, and the gift is the account’s', async () => {
    const stamp = Date.now().toString(36)
    const account = (await payload.create({
      collection: 'accounts' as never,
      data: {
        email: `member-${stamp}@example.test`,
        name: 'Mira Member',
        password: `pw-${stamp}-Aa1!`,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const asked: Record<string, unknown>[] = []
    const adapter = paymentOptions(payload).processors[0]!
    const client = adapter.client
    adapter.client = () =>
      ({
        checkout: {
          sessions: {
            create: async (params: Record<string, unknown>) => {
              asked.push(params)
              return { url: 'https://checkout.example/member' }
            },
          },
        },
        customers: { create: async () => ({ id: `cus_member_${stamp}` }) },
      }) as never
    try {
      const req = await createPayloadRequest({
        payload,
        user: { ...account, collection: 'accounts' } as never,
      })
      req.data = { amount: 2500, frequency: 'one-time', locale: 'en' }
      expect((await createCheckoutEndpoint.handler(req)).status).toBe(200)
    } finally {
      adapter.client = client
    }
    expect(asked[0]).toMatchObject({ customer: `cus_member_${stamp}` })
    expect(asked[0]).not.toHaveProperty('client_reference_id')

    const handlers = stripeWebhooksOf(payload).find(
      (entry) => entry.owner === 'donation',
    )!.handlers
    await handlers['checkout.session.completed']!({
      event: {
        data: {
          object: {
            amount_total: 2500,
            currency: 'usd',
            customer: `cus_member_${stamp}`,
            metadata: { paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_member_${stamp}`,
            payment_status: 'paid',
          },
        },
      } as never,
      req: await createPayloadRequest({ payload }),
      stripe: {
        paymentIntents: {
          retrieve: async (id: string) => ({
            id,
            latest_charge: {
              created: 1_700_000_000,
              id: `ch_${id}`,
              payment_method_details: { type: 'card' },
            },
          }),
        },
      } as never,
    })
    const [gift] = (
      await payload.find({
        collection: 'donations',
        depth: 0,
        overrideAccess: true,
        where: { externalReference: { equals: `pi_member_${stamp}` } },
      })
    ).docs
    expect(gift).toMatchObject({
      donor: account.id,
      email: `member-${stamp}@example.test`,
    })

    // The year's letter verifies with no public id on the account: its
    // donor is found among the year's donors by the id the code spells.
    const year = giftYearOf(gift as never)
    const asking = await createPayloadRequest({
      payload,
      user: { ...account, collection: 'accounts' } as never,
    })
    Object.assign(asking, {
      searchParams: new URLSearchParams(`type=annual&year=${year}`),
    })
    const codeEndpoint = donationLetterEndpoints.find(({ path }) =>
      path.endsWith('/code'),
    )!
    const { code } = (await (
      (await codeEndpoint.handler(asking)) as Response
    ).json()) as { code: string }
    const verifying = await createPayloadRequest({ payload })
    Object.assign(verifying, {
      searchParams: new URLSearchParams(`code=${code}`),
    })
    const verified = (await (
      (await donationVerifyEndpoint.handler(verifying)) as Response
    ).json()) as Record<string, unknown>
    expect(verified).toMatchObject({
      donationCount: 1,
      donorName: 'Mira Member',
      valid: true,
    })
  })
})
