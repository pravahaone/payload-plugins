import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import {
  getPaymentInstructions,
  paymentPlugin,
  type PaymentOptions,
} from '../../src'
import { paymentInstructionsEndpoint } from '../../src/instructions/read'
import { stripeAdapter } from '../../src/stripe'

/**
 * The ways to pay follow the app's own fallback rules: a language whose
 * `fallbackLocale` is another language shows the organization's words in
 * that language where its own are missing, not in the default language. A
 * config of its own, under its own Postgres schema, since the dev configs
 * have no such language.
 */

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'

const nobody = () => false

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({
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
        schemaName: 'fallback',
      }),
      localization: {
        defaultLocale: 'en',
        fallback: true,
        locales: [
          { code: 'en', label: 'English' },
          { code: 'es', label: 'Español' },
          { code: MEXICAN, fallbackLocale: 'es', label: 'Español (México)' },
        ],
      },
      plugins: [
        paymentPlugin({
          access: {
            managePaymentInstructions: nobody,
            reconcilePayments: nobody,
          },
          processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
          // The organization's words, in English and Spanish only.
          waysToPay: [
            {
              method: 'cash',
              note: {
                en: `Bring the exact amount ${stamp}`,
                es: `Traiga el importe exacto ${stamp}`,
              },
            },
            {
              method: 'other',
              name: {
                en: `Bill pay ${stamp}`,
                es: `Pago de facturas ${stamp}`,
              },
            },
          ],
        } as PaymentOptions),
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-payment-fallback',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/**
 * Returns the organization's own words in the rows: the cash row's note,
 * and the name of its own method.
 */
const ownWords = (
  instructions: { label: string; method: string; note?: string }[],
) => [
  instructions.find(({ method }) => method === 'cash')?.note,
  instructions.find(({ method }) => method === 'other')?.label,
]

describe('a language that falls back to another', () => {
  it('words the ways to pay in the language they fall back to', async () => {
    const spanish = [
      `Traiga el importe exacto ${stamp}`,
      `Pago de facturas ${stamp}`,
    ]
    expect(ownWords(await getPaymentInstructions(payload, 'es'))).toEqual(
      spanish,
    )
    expect(ownWords(await getPaymentInstructions(payload, MEXICAN))).toEqual(
      spanish,
    )
  })

  it('answers the endpoint in the language they fall back to', async () => {
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      searchParams: new URLSearchParams(`locale=${MEXICAN}`),
    })
    const response = (await paymentInstructionsEndpoint.handler(
      req,
    )) as Response
    const { instructions } = (await response.json()) as {
      instructions: { label: string; method: string; note?: string }[]
    }
    expect(ownWords(instructions)).toEqual([
      `Traiga el importe exacto ${stamp}`,
      `Pago de facturas ${stamp}`,
    ])
  })
})
