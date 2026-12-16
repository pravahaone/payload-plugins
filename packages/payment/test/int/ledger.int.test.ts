import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import { paymentEntriesField, paymentPlugin } from '../../src'
import { stripeAdapter } from '../../src/stripe'

/**
 * A ledger written through the API: who recorded a row, and where it came
 * from, are the server's to say. A request names neither; the processor
 * and the inbox, which write with access overridden, still do.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

const signedIn = ({ req }: { req: { user?: unknown } }) => Boolean(req.user)

const config = buildConfig({
  collections: [
    { slug: 'accounts', auth: true, fields: [] },
    {
      slug: 'images',
      fields: [],
      upload: {
        staticDir: path.resolve(dirname, '../../dev/standalone-media'),
      },
    },
    {
      slug: 'ledgers',
      access: {
        create: signedIn,
        read: signedIn,
        update: signedIn,
      },
      fields: [
        paymentEntriesField({
          internalRead: signedIn,
          update: signedIn,
          users: 'accounts' as never,
        }),
      ],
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
    // Its own Postgres schema, so it never pushes over the other shapes.
    schemaName: 'ledger',
  }),
  plugins: [
    paymentPlugin({
      access: {
        managePaymentInstructions: signedIn,
        reconcilePayments: signedIn,
      },
      slugMap: { users: 'accounts' as never },
      processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
    }),
  ],
  secret: 'ledger',
  telemetry: false,
})

type Entry = {
  amount: number
  enteredBy?: null | string
  id?: string
  method: string
  processorMethod?: null | string
  source?: string
}

let payload: Payload
let clerk: { id: string }
let treasurer: { id: string }

const account = async (email: string) =>
  (await payload.create({
    collection: 'accounts' as never,
    data: { email, password: 'ledger-password-1' } as never,
    overrideAccess: true,
  })) as unknown as { id: string }

const getEntries = async (id: string) =>
  (
    (await payload.findByID({
      collection: 'ledgers' as never,
      depth: 0,
      id,
      overrideAccess: true,
    })) as unknown as { entries: Entry[] }
  ).entries

/** The clerk's write as the REST API makes it: access checked, the clerk signed in. */
const asClerk = () => ({
  overrideAccess: false,
  user: { ...clerk, collection: 'accounts' } as never,
})

beforeAll(async () => {
  payload = await getPayload({ config })
  await payload.delete({
    collection: 'ledgers' as never,
    where: { id: { exists: true } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'accounts' as never,
    where: { id: { exists: true } },
    overrideAccess: true,
  })
  clerk = await account('clerk@staff.example')
  treasurer = await account('treasurer@staff.example')
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('who recorded a ledger row', () => {
  it('is the signed-in person, whatever a new row says', async () => {
    const ledger = (await payload.create({
      collection: 'ledgers' as never,
      data: {
        entries: [
          {
            amount: 5000,
            enteredBy: treasurer.id,
            method: 'cash',
            processorMethod: 'card',
            source: 'processor',
          },
        ],
      } as never,
      ...asClerk(),
    })) as unknown as { id: string }
    const [entry] = await getEntries(ledger.id)
    expect(entry).toMatchObject({
      enteredBy: clerk.id,
      processorMethod: null,
      source: 'staff',
    })
  })

  it('is the signed-in person for a row added later', async () => {
    const ledger = (await payload.create({
      collection: 'ledgers' as never,
      data: { entries: [] } as never,
      overrideAccess: true,
    })) as unknown as { id: string }
    await payload.update({
      collection: 'ledgers' as never,
      data: {
        entries: [
          {
            amount: 5000,
            enteredBy: treasurer.id,
            method: 'cash',
            source: 'processor',
          },
        ],
      } as never,
      id: ledger.id,
      ...asClerk(),
    })
    const [entry] = await getEntries(ledger.id)
    expect(entry).toMatchObject({ enteredBy: clerk.id, source: 'staff' })
  })

  it('stays as recorded when a request rewrites the row', async () => {
    const ledger = (await payload.create({
      collection: 'ledgers' as never,
      data: {
        entries: [
          {
            amount: 2500,
            method: 'card',
            processorMethod: 'card',
            receivedAt: new Date().toISOString(),
            source: 'processor',
          },
        ],
      } as never,
      overrideAccess: true,
    })) as unknown as { id: string }
    const [recorded] = await getEntries(ledger.id)
    await payload.update({
      collection: 'ledgers' as never,
      data: {
        entries: [
          {
            ...recorded,
            enteredBy: treasurer.id,
            processorMethod: 'cash',
            source: 'staff',
          },
        ],
      } as never,
      id: ledger.id,
      ...asClerk(),
    })
    const [entry] = await getEntries(ledger.id)
    expect(entry).toMatchObject({
      enteredBy: null,
      id: recorded!.id,
      processorMethod: 'card',
      source: 'processor',
    })
  })

  it('is what the server says when it writes with access overridden', async () => {
    const ledger = (await payload.create({
      collection: 'ledgers' as never,
      data: {
        entries: [
          {
            amount: 2500,
            enteredBy: treasurer.id,
            method: 'zelle',
            source: 'inbox',
          },
          {
            amount: 1000,
            method: 'card',
            processorMethod: 'link',
            source: 'processor',
          },
        ],
      } as never,
      overrideAccess: true,
    })) as unknown as { id: string }
    const [inbox, processor] = await getEntries(ledger.id)
    expect(inbox).toMatchObject({ enteredBy: treasurer.id, source: 'inbox' })
    expect(processor).toMatchObject({
      enteredBy: null,
      processorMethod: 'link',
      source: 'processor',
    })
  })
})

describe('who confirmed a payer pairing', () => {
  it('is not a request’s to name', async () => {
    const pairing = (await payload.create({
      collection: 'payer-pairings',
      data: {
        confirmedBy: treasurer.id,
        identity: 'zelle:ledger-forged',
        label: 'Forged',
        member: clerk.id,
      } as never,
      ...asClerk(),
    })) as unknown as { id: string }
    await payload.update({
      collection: 'payer-pairings',
      data: { confirmedBy: treasurer.id } as never,
      id: pairing.id,
      ...asClerk(),
    })
    const stored = (await payload.findByID({
      collection: 'payer-pairings',
      depth: 0,
      id: pairing.id,
      overrideAccess: true,
    })) as unknown as { confirmedBy?: null | string }
    expect(stored.confirmedBy ?? null).toBeNull()
  })
})
