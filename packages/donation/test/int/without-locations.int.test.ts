import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path, { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Config,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { messagingPlugin } from '@pravahaone/payload-messaging'
import { messagingOptions } from '@pravahaone/payload-messaging/server'
import { paymentPlugin } from '@pravahaone/payload-payment'
import {
  stripeAdapter,
  stripeWebhooksOf,
} from '@pravahaone/payload-payment/stripe'

import { donationPlugin } from '../../src'
import { donationLetterEndpoints } from '../../src/endpoints/letter'
import { donationVerifyEndpoint } from '../../src/endpoints/verify'
import { donationOptions } from '../../src/options'
import { readIssuer, readSignature } from '../../src/server/issuer'
import { waysToDonate } from '../../src/server/ways-to-donate'

/**
 * The plugin in a site without the location plugin:
 * payment and messaging alone, the receipts issued by the site's
 * `receipt.issuer`. No donation names a location, and every receipt, letter
 * and page names the issuer. Its own Postgres schema in the package's
 * database.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))
const stamp = Date.now().toString(36)
const signature = path.resolve(dirname, '../../dev/logo.svg')

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

const configWithPlugins = (
  plugins: Config['plugins'],
  collections: Config['collections'] = [],
) =>
  buildConfig({
    admin: { timezones: { defaultTimezone: 'America/Chicago' } },
    collections: [
      {
        slug: 'media',
        fields: [{ name: 'alt', type: 'text' }],
        upload: {
          staticDir: path.resolve(dirname, '../../dev/without-locations-media'),
        },
      },
      {
        slug: 'users',
        auth: true,
        fields: [{ name: 'name', type: 'text' }],
      },
      ...collections,
    ],
    db: postgresAdapter({
      idType: 'uuidv7',
      pool: {
        connectionString:
          process.env.PRAVAHA_DONATION_DATABASE_URL ||
          'postgresql://localhost:5432/pravaha_donation',
      },
      push: true,
      schemaName: 'without_locations',
    }),
    editor: lexicalEditor(),
    plugins,
    secret: 'pravaha-donation-without-locations',
    serverURL: 'https://example.com',
  })

const payment = paymentPlugin({
  access: { managePaymentInstructions: signedIn, reconcilePayments: signedIn },
  processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
})

const donation = donationPlugin({
  access: { manageDonations: signedIn, readDonations: signedIn },
  letter: { logo: signature },
  notify: { failedPayments: () => [] },
  receipt: {
    issuer: {
      taxId: '12-3456789',
      legalName: 'Example Organization, Inc.',
      mailingAddress: { city: 'Eastfield', state: 'OH' },
      signatoryName: 'Tara Treasurer',
      signature,
      taxStatus: 'us-501c3',
    },
  },
})

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({
    config: configWithPlugins([
      messagingPlugin({
        mail: {
          sender: {
            address: 'giving@example.com',
            name: 'Example Organization',
          },
        },
        site: { name: 'Example Organization' },
      }),
      payment,
      donation,
    ]),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** Every field name a collection or global declares, at any depth. */
const namesIn = (fields: unknown): string[] =>
  [...JSON.stringify(fields).matchAll(/"name":"([^"]+)"/g)].map(
    ([, name]) => name!,
  )

const endpoint = (suffix: string) =>
  donationLetterEndpoints.find(({ path }) => path.endsWith(suffix))!.handler

const ask = async (
  handler: (req: PayloadRequest) => Promise<Response> | Response,
  params: string,
  user?: unknown,
) => {
  const req = await createPayloadRequest({
    payload,
    ...(user ? { user: { ...(user as object), collection: 'users' } } : {}),
  } as never)
  Object.assign(req, { searchParams: new URLSearchParams(params) })
  return (await (await handler(req)).json()) as Record<string, unknown>
}

describe('donationPlugin() where the app has no locations', () => {
  it('keeps no location, no entity and no PayPal link by location', () => {
    expect(donationOptions(payload).places).toBe(false)
    for (const slug of ['donations', 'recurring-donations'] as const) {
      const names = namesIn(payload.collections[slug]!.config.fields)
      expect(names, slug).not.toContain('location')
      expect(names, slug).not.toContain('receiptingEntity')
    }
    const instructions = payload.globals.config.find(
      (global) => global.slug === 'payment-instructions',
    )!
    expect(namesIn(instructions.fields)).not.toContain('paypalByLocation')
  })

  it('refuses an issuer where the app has locations, whose entities issue the receipts', async () => {
    await expect(
      configWithPlugins(
        [payment, donation],
        [
          { slug: 'locations', fields: [] },
          { slug: 'legal-entities', fields: [] },
        ],
      ),
    ).rejects.toThrow(/leave `receipt.issuer` out/)
  })
})

describe('a receipt where the app has no locations', () => {
  it('records a guest’s card gift for no location, and names the issuer on its receipt', async () => {
    const sink = mkdtempSync(join(tmpdir(), 'donation-without-locations-'))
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
            metadata: { location: 'nowhere', paymentType: 'donation' },
            mode: 'payment',
            payment_intent: `pi_nowhere_${stamp}`,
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
        where: { processorReference: { equals: `pi_nowhere_${stamp}` } },
      })
    ).docs
    expect(gift).toMatchObject({ email: address, receiptSent: false })
    expect(gift).not.toHaveProperty('location')
    await payload.jobs.run({ allQueues: true, overrideAccess: true })
    expect(
      await payload.findByID({
        collection: 'donations',
        depth: 0,
        id: gift!.id,
        overrideAccess: true,
      }),
    ).toMatchObject({ receiptSent: true })
    const [mail] = readdirSync(sink).map(
      (file) =>
        JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
          text: string
          to: string
        },
    )
    expect(mail?.to).toBe(address)
    expect(mail?.text).toContain(
      'Example Organization, Inc., Tax ID 12-3456789',
    )
    expect(mail?.text).toContain(
      'Example Organization, Inc. is a 501(c)(3) tax-exempt organization (EIN 12-3456789).',
    )
  })

  it('says the issuer’s tax status on the donate page', async () => {
    expect((await waysToDonate(payload, 'en')).statement).toContain(
      'Example Organization, Inc. is a 501(c)(3)',
    )
  })

  it('stamps a letter with the issuer’s signature file', async () => {
    const issuer = await readIssuer(payload, null)
    expect(await readSignature(payload, issuer)).toEqual(
      readFileSync(signature),
    )
  })
})

describe('an annual letter where the app has no locations', () => {
  it('is the issuer’s, and verifies for the gifts it receipted', async () => {
    const donor = await payload.create({
      collection: 'users',
      data: {
        email: `donor-${stamp}@example.test`,
        name: 'Dev Donor',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const gift = (base: Record<string, unknown>) =>
      payload.create({
        collection: 'donations',
        data: {
          amount: 5000,
          currency: 'usd',
          donatedAt: new Date().toISOString(),
          donor: donor.id,
          email: donor.email,
          method: 'check',
          status: 'completed',
          ...base,
        } as never,
        overrideAccess: true,
      })
    // Typed in with no zone: the site's, since no location says one.
    const typed = await gift({})
    expect(typed.timeZone).toBe('America/Chicago')
    // A giving platform's gift is not the issuer's to count.
    await gift({ receiptedBy: 'giving-platform', receiptedByName: 'A Fund' })

    const identities = await ask(endpoint('/identities'), '', donor)
    expect(identities).toMatchObject({
      entities: [
        {
          taxId: '12-3456789',
          id: 'issuer',
          legalName: 'Example Organization, Inc.',
        },
      ],
      fallbackEntity: 'issuer',
      locations: [],
    })

    const year = new Date().getUTCFullYear()
    const { code } = await ask(
      endpoint('/code'),
      `type=annual&year=${year}&entity=issuer`,
      donor,
    )
    expect(
      await ask(donationVerifyEndpoint.handler, `code=${String(code)}`),
    ).toMatchObject({
      donationCount: 1,
      donorName: 'Dev Donor',
      legalName: 'Example Organization, Inc.',
      valid: true,
    })
  })
})
