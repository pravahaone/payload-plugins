import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import { paymentPlugin, type PaymentOptions } from '../../src'
import {
  getOfferedMethods,
  paymentInstructionsEndpoint,
} from '../../src/instructions/read'

/**
 * The ways to pay outside the processor, as the site lists them in the
 * plugin's `waysToPay` option: worded for whoever asks, by what each row is
 * offered for, with bank details sent only while the site publishes them.
 * A config of its own, under its own Postgres schema, since the rows are
 * the config's.
 */

const nobody = () => false

const BANK = {
  accountName: 'Example Organization',
  accountNumber: '000123456789',
  bankName: 'Example Bank',
  routingNumber: '011000015',
  swift: 'EXAMPLEXX',
}

/** A site with these ways to pay, under its own schema. */
const siteWith = (schemaName: string, waysToPay: unknown[]) =>
  getPayload({
    config: buildConfig({
      collections: [{ slug: 'users', auth: true, fields: [] }],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PAYMENT_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_payment',
        },
        push: true,
        schemaName,
      }),
      localization: { defaultLocale: 'en', locales: ['en', 'es'] },
      plugins: [
        paymentPlugin({
          access: {
            managePaymentInstructions: nobody,
            reconcilePayments: nobody,
          },
          waysToPay,
        } as unknown as PaymentOptions),
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-payment-ways',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: `ways-${schemaName}`,
  })

let payload: Payload
let unpublished: Payload
let none: Payload

beforeAll(async () => {
  payload = await siteWith('ways', [
    { method: 'check', payee: 'Example Organization' },
    {
      link: 'https://paypal.example/donate',
      method: 'paypal',
      offeredFor: ['donations'],
    },
    { ...BANK, bankDetails: 'published', method: 'bank-transfer' },
    {
      method: 'zelle',
      handle: 'pay@example.org',
      qr: '/zelle.png',
      note: { en: 'No fees.', es: 'Sin comisiones.' },
    },
  ])
  unpublished = await siteWith('ways_on_request', [
    { ...BANK, bankDetails: 'on-request', method: 'bank-transfer' },
  ])
  none = await siteWith('ways_none', [])
})

afterAll(async () => {
  for (const site of [payload, unpublished, none]) await site?.db.destroy?.()
})

/** What `GET /api/payment-instructions` answers a site, as text and as rows. */
const ask = async (site: Payload, query: string) => {
  const req = await createPayloadRequest({ payload: site })
  Object.assign(req, { searchParams: new URLSearchParams(query) })
  const response = (await paymentInstructionsEndpoint.handler(req)) as Response
  const text = await response.text()
  return {
    cache: response.headers.get('Cache-Control'),
    rows: (
      JSON.parse(text) as {
        instructions: {
          label: string
          lines: string[]
          method: string
          note?: string
          qr?: string
        }[]
      }
    ).instructions,
    text,
  }
}

describe('the ways to pay outside the processor', () => {
  it('are the rows of the option, worded for whoever asks, by what each row is offered for', async () => {
    const { cache, rows } = await ask(payload, 'for=donations&locale=en')
    expect(cache).toBe('public, max-age=60')
    expect(rows.map((row) => row.method)).toEqual([
      'check',
      'paypal',
      'bank-transfer',
      'zelle',
    ])
    expect(rows[0]!.lines).toEqual([
      'Make your check payable to Example Organization.',
    ])
    expect(rows[3]).toMatchObject({ note: 'No fees.', qr: '/zelle.png' })
    // A PayPal donate button is not how a stay is paid.
    expect(
      (await ask(payload, 'for=bookings')).rows.map((row) => row.method),
    ).toEqual(['check', 'bank-transfer', 'zelle'])
    expect(await getOfferedMethods(payload, 'bookings')).toEqual([
      'check',
      'bank-transfer',
      'zelle',
    ])
  })

  it('say a translated note in the reader’s language', async () => {
    const { rows } = await ask(payload, 'locale=es')
    expect(rows.find((row) => row.method === 'zelle')?.note).toBe(
      'Sin comisiones.',
    )
  })

  it('send bank details while the site publishes them, and never while they are on request', async () => {
    const published = await ask(payload, 'locale=en')
    expect(published.text).toContain('000123456789')
    const onRequest = await ask(unpublished, 'locale=en')
    expect(onRequest.rows[0]!.lines).toEqual(['Ask us for the bank details.'])
    for (const value of Object.values(BANK)) {
      expect(onRequest.text).not.toContain(value)
    }
  })

  it('are none where the site lists none, and no global holds them', async () => {
    expect((await ask(none, 'locale=en')).rows).toEqual([])
    expect(await getOfferedMethods(none, 'donations')).toEqual([])
    expect(payload.globals.config.map(({ slug }) => slug)).not.toContain(
      'payment-instructions',
    )
  })
})
