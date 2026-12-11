import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig } from 'payload'

import { paymentPlugin } from '../src'
import { stripeAdapter } from '../src/stripe'
import { EXAMPLE_BANK } from './bank'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

/**
 * A site that is not Pravaha: its own auth and upload collections under
 * other slugs, no `pravaha()`, the plugin given an adapter, a bank and a
 * predicate of the site's own. What the standalone suite holds the shape
 * to.
 */
export default buildConfig({
  collections: [
    { slug: 'accounts', auth: true, fields: [] },
    {
      slug: 'images',
      fields: [],
      upload: { staticDir: path.resolve(dirname, 'standalone-media') },
    },
  ],
  db: postgresAdapter({
    idType: 'uuidv7',
    migrationDir: path.resolve(dirname, '../src/migrations'),
    pool: {
      connectionString:
        process.env.PRAVAHA_PAYMENT_DATABASE_URL ||
        'postgresql://localhost:5432/pravaha_payment',
    },
    push: true,
    // Shares the package's database with `payload.config.ts` under its own
    // Postgres schema, so the two shapes never push over each other.
    schemaName: 'standalone',
  }),
  plugins: [
    paymentPlugin({
      access: {
        managePaymentInstructions: signedIn,
        reconcilePayments: signedIn,
      },
      bank: { profiles: [EXAMPLE_BANK] },
      slugs: { media: 'images' as never, users: 'accounts' as never },
      processors: [stripeAdapter({ secretKey: 'sk_test_fake' })],
    }),
  ],
  secret: 'standalone',
})
