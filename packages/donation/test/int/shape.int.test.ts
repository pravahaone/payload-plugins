import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getDonationOptions } from '../../src/options'
import { donationPlugin } from '../../src/plugin'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * The plugin's shape: the options it was given held on the
 * config, the site's roles answering its permissions, and the refusal to boot
 * without the payment plugin, which holds the card processor, the inbox and
 * the ways to pay.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('donationPlugin()', () => {
  it('holds the options it was given, with defaults for the rest', () => {
    const options = getDonationOptions(payload)
    expect(options.letter.logo).toBe(
      path.resolve(dirname, '../../dev/logo.svg'),
    )
    expect(options.accountPath).toBe('/account/donations')
    expect(options.slugMap.users).toBe('users')
    expect(options.overrides).toEqual({})
    // The site's roles answer its permissions: the superuser keeps the
    // ledger, an account with no grant does not.
    const asking = (user: unknown) => ({
      req: { payload, user: user as never },
    })
    const superuser = { grants: [{ role: 'superuser' }] }
    expect(options.access.manageDonations(asking(superuser))).toBe(true)
    expect(options.access.readDonations(asking({ grants: [] }))).toBe(false)
  })

  it('refuses to boot without the payment plugin, naming the card processor as the reason', async () => {
    await expect(
      buildConfig({
        collections: [{ slug: 'users', auth: true, fields: [] }],
        db: postgresAdapter({ pool: { connectionString: 'postgres://x' } }),
        plugins: [
          donationPlugin({
            access: { manageDonations: () => true, readDonations: () => true },
            notify: { failedPayments: () => [] },
          }),
        ],
        secret: 'standalone',
      }),
    ).rejects.toThrow(/needs `paymentPlugin`/)
  })
})
