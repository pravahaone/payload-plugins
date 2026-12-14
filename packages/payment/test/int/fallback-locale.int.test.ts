import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import {
  paymentInstructionsEndpoint,
  paymentInstructionsFor,
  paymentPlugin,
} from '../../src'
import { stripeAdapter } from '../../src/stripe'

/**
 * The ways to pay follow the app's own fallback rules: a language whose
 * `fallbackLocale` is another language shows the organization's words in
 * that language where its own are missing, not in the default language. A
 * config of its own, under its own Postgres schema, since the dev configs
 * have no such language.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

/** A language that falls back to Spanish, not to English. */
const MEXICAN = 'es-MX'

const nobody = () => false

let payload: Payload
const stamp = Date.now().toString(36)

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        { slug: 'users', auth: true, fields: [] },
        {
          slug: 'media',
          fields: [],
          upload: { staticDir: path.resolve(dirname, '../../dev/media') },
        },
      ],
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
        }),
      ],
      secret: process.env.PAYLOAD_SECRET || 'pravaha-payment-fallback',
      typescript: { autoGenerate: false },
    }),
    key: 'fallback-locale',
  })

  await payload.updateGlobal({
    slug: 'payment-instructions',
    data: {
      methods: [
        { method: 'cash', note: `Bring the exact amount ${stamp}` },
        { method: 'other', name: `Bill pay ${stamp}` },
      ],
    } as never,
    overrideAccess: true,
  })
  const { methods } = (await payload.findGlobal({
    slug: 'payment-instructions',
    depth: 0,
    overrideAccess: true,
  })) as { methods: { id: string }[] }
  await payload.updateGlobal({
    slug: 'payment-instructions',
    data: {
      methods: [
        {
          ...methods[0],
          note: `Traiga el importe exacto ${stamp}`,
        },
        { ...methods[1], name: `Pago de facturas ${stamp}` },
      ],
    } as never,
    locale: 'es',
    overrideAccess: true,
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
    expect(ownWords(await paymentInstructionsFor(payload, 'es'))).toEqual(
      spanish,
    )
    expect(ownWords(await paymentInstructionsFor(payload, MEXICAN))).toEqual(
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
