import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import {
  buildConfig,
  createPayloadRequest,
  getPayload,
  type Payload,
} from 'payload'

import { encryptValue, isEncrypted } from '@pravahaone/payload-fields/encrypted'

import { profilePlugin } from '../../src'
import { eraseAccount } from '../../src/account/erase-account'

/**
 * After a key is rotated out without re-encrypting, a stored birthdate is
 * an envelope no current key opens. Erasure writes `birthdate: null` and
 * its journal says the birthdate was cleared, so the column is empty after.
 */

const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)
const stamp = Date.now().toString(36)
const KEY = 'pravaha-unreadable-current-key-0000000001'
const OLD_KEY = 'pravaha-unreadable-rotated-out-key-000002'

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({
    config: buildConfig({
      db: postgresAdapter({
        idType: 'uuidv7',
        pool: {
          connectionString:
            process.env.PRAVAHA_PROFILE_DATABASE_URL ||
            'postgresql://localhost:5432/pravaha_profile',
        },
        push: true,
        schemaName: 'erase_unreadable_birthdate',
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
          crypto: { encryptionKeys: [KEY] },
          memberPolicy: { collectBirthdate: true },
        }),
      ],
      secret: 'pravaha-profile-unreadable-',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

/** The birthdate column as stored, not decrypted. */
const storedBirthdate = async (id: number | string) => {
  const row = (await payload.db.findOne({
    collection: 'users',
    where: { id: { equals: id } },
  })) as { birthdate?: unknown } | null
  return row?.birthdate ?? null
}

describe('erasing a birthdate no current key opens', () => {
  it('leaves no envelope in the column', async () => {
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `unreadable-${stamp}@real.tld`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // Encrypted under a key since rotated out without `reencryptFields`.
    const lost = encryptValue('1985-03-15', payload, [OLD_KEY])
    await payload.db.updateOne({
      collection: 'users',
      data: { birthdate: lost },
      id: user.id,
    })
    expect(isEncrypted(await storedBirthdate(user.id))).toBe(true)

    const result = await eraseAccount({
      id: user.id,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    expect(result?.failed ?? [], 'erase steps that failed').toEqual([])
    const journal = await payload.find({
      collection: 'user-journal',
      overrideAccess: true,
      where: { user: { equals: user.id } },
    })
    expect(JSON.stringify(journal.docs)).toContain('birthdate')
    expect
      .soft(await storedBirthdate(user.id), 'birthdate column after erasure')
      .toBeNull()
  })
})
