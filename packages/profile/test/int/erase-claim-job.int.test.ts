import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import { profilePlugin } from '../../src'
import { eraseAccount } from '../../src/account/erase-account'

/**
 * Once an account is erased, its address does not stay in the
 * `payload_jobs` table in a queued `profileClaimRecords` job's input.
 */

const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)
const stamp = Date.now().toString(36)
const ADDRESS = `claim-job-${stamp}@pravaha-int.org`

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      collections: [
        {
          slug: 'donations',
          fields: [
            { name: 'email', type: 'email', required: true },
            { name: 'donor', type: 'relationship', relationTo: 'users' },
          ],
        },
      ],
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PROFILE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_profile',
        },
        push: true,
        schemaName: 'erase_claim_job',
      }),
      plugins: [
        profilePlugin({
          access: {
            manageCredentials: signedIn,
            updateUsers: signedIn,
            eraseUsers: signedIn,
            writeUserRecords: signedIn,
            manageUserRecords: signedIn,
            memorializeUsers: signedIn,
            mergeUsers: signedIn,
            readUsers: signedIn,
            reassignUserRecords: signedIn,
          },
          records: [{ collection: 'donations', email: 'email', link: 'donor' }],
        }),
      ],
      secret: 'pravaha-profile-claim-job-',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const jobsHolding = async (address: string) => {
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
  })
  return docs.filter((job) => JSON.stringify(job).includes(address))
}

describe('an erased account and its queued claim job', () => {
  it('leaves no job that holds the erased address', async () => {
    const ada = await payload.create({
      collection: 'users',
      data: {
        email: ADDRESS,
        emailVerified: false,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // Verifying the address queues the claim job, with the address in it.
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: ada.id,
      overrideAccess: true,
    })
    const queued = await jobsHolding(ADDRESS)
    expect(
      queued.length,
      'a claim job holds the address before the erase',
    ).toBe(1)
    expect((queued[0] as { taskSlug?: string }).taskSlug).toBe(
      'profileClaimRecords',
    )

    const result = await eraseAccount({
      id: ada.id,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    expect(result?.failed ?? [], 'erase steps that failed').toEqual([])

    expect
      .soft(
        (await jobsHolding(ADDRESS)).map(
          (job) => (job as { taskSlug?: string }).taskSlug,
        ),
        'jobs still holding the erased address',
      )
      .toEqual([])
  })
})
