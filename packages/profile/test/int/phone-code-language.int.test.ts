import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import { profilePlugin } from '../../src'
import { getPreferredLocaleByPhone } from '../../src/email/email-locale'

/**
 * The text that carries a phone verification code is written in the
 * language of the account the number belongs to. The number is not verified
 * yet when the code goes out, so the lookup finds the account by its
 * unverified row too.
 */

const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)
const stamp = Date.now().toString(36)
const UNVERIFIED = '+14155550135'
const VERIFIED = '+14155550136'
const SHARED = '+14155550137'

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
        schemaName: 'phone_code_language',
      }),
      localization: {
        defaultLocale: 'en',
        locales: ['en', 'es'],
      },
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
        }),
      ],
      secret: 'pravaha-profile-phone-language-',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const member = (email: string, number: string) =>
  payload.create({
    collection: 'users',
    data: {
      email,
      emailVerified: true,
      password: 'int-test-password-1',
      phones: [{ number }],
      preferredLocale: 'es',
    } as never,
    overrideAccess: true,
  })

describe('the language of a phone verification text', () => {
  it("is the member's own for a number not yet verified", async () => {
    const v = await member(`phone-language-v-${stamp}@real.tld`, VERIFIED)
    // A number becomes the verified primary only through the code flow;
    // the column it fills is written here as that flow leaves it.
    await payload.db.updateOne({
      collection: 'users',
      data: { phoneNumber: VERIFIED, phoneNumberVerified: true },
      id: v.id,
    })
    await member(`phone-language-u-${stamp}@real.tld`, UNVERIFIED)
    // Control: a verified number finds its member.
    expect(await getPreferredLocaleByPhone(payload, VERIFIED)).toBe('es')
    expect
      .soft(
        await getPreferredLocaleByPhone(payload, UNVERIFIED),
        'locale found for a number the member is verifying',
      )
      .toBe('es')
  })

  it('is the default for a number two members list', async () => {
    await member(`phone-language-a-${stamp}@real.tld`, SHARED)
    await member(`phone-language-b-${stamp}@real.tld`, SHARED)
    expect(await getPreferredLocaleByPhone(payload, SHARED)).toBeUndefined()
  })
})
