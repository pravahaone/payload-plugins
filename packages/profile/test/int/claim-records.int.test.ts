import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresAdapter } from '@payloadcms/db-postgres'
import { buildConfig, getPayload, type Payload } from 'payload'

import { profilePlugin } from '../../src'

/**
 * Profile's claim by address in a site that is not
 * Pravaha: the site names its own records (donations by their address, seats
 * by a contact's, a hosted seat left out), and an address an account
 * verifies links the rows at it that no account holds, once the job
 * runner has run. Its own Postgres schema in the package's database.
 */

// This site's staff are its signed-in accounts.
const signedIn = ({ req }: { req: { user: unknown } }) => Boolean(req.user)

const stamp = Date.now().toString(36)
const ADDRESS = `ada-${stamp}@pravaha-int.org`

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
        {
          slug: 'seats',
          fields: [
            { name: 'event', type: 'text', required: true },
            {
              name: 'contact',
              type: 'group',
              fields: [{ name: 'email', type: 'email' }],
            },
            { name: 'hosted', type: 'checkbox', defaultValue: false },
            { name: 'holder', type: 'relationship', relationTo: 'users' },
          ],
          // One seat an event per account, as a registration is.
          indexes: [{ fields: ['event', 'holder'], unique: true }],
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
        schemaName: 'claim_records',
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
          records: [
            { collection: 'donations', email: 'email', link: 'donor' },
            {
              collection: 'seats',
              email: 'contact.email',
              link: 'holder',
              where: { hosted: { not_equals: true } },
            },
            // A collection this site does not have is passed over.
            { collection: 'orders', email: 'email', link: 'customer' },
          ],
        }),
      ],
      secret: 'pravaha-profile-claim-records',
      telemetry: false,
      typescript: { autoGenerate: false },
    }),
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const createUser = (email: string, emailVerified: boolean) =>
  payload.create({
    collection: 'users',
    data: { email, emailVerified, password: 'int-test-password-1' } as never,
    overrideAccess: true,
  })

const donation = (email: string, donor?: number | string) =>
  payload.create({
    collection: 'donations' as never,
    data: { email, ...(donor ? { donor } : {}) } as never,
    overrideAccess: true,
  }) as Promise<{ id: number | string }>

const seat = (event: string, hosted = false, holder?: number | string) =>
  payload.create({
    collection: 'seats' as never,
    data: {
      contact: { email: ADDRESS },
      event,
      hosted,
      ...(holder ? { holder } : {}),
    } as never,
    overrideAccess: true,
  }) as Promise<{ id: number | string }>

const getLink = async (
  collection: string,
  id: number | string,
  field: string,
): Promise<unknown> => {
  const doc = (await payload.findByID({
    collection: collection as never,
    depth: 0,
    id,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
  return doc[field] ?? null
}

describe('the users collection profile makes where the app has none', () => {
  it('keeps the preferences at the top level, where the account model reads them', async () => {
    const user = await createUser(`prefs-${stamp}@pravaha-int.org`, true)
    const updated = (await payload.update({
      collection: 'users',
      data: { preferredLocale: 'en', timezone: 'America/Chicago' } as never,
      id: user.id,
      overrideAccess: true,
    })) as unknown as { preferredLocale?: string; timezone?: string }
    expect(updated.preferredLocale).toBe('en')
    expect(updated.timezone).toBe('America/Chicago')
  })
})

describe('profile’s claim by a verified address', () => {
  it('links the rows at the address no account holds, once the runner runs', async () => {
    const other = await createUser(`other-${stamp}@pravaha-int.org`, true)
    const ada = await createUser(ADDRESS, false)
    // Unverified, the address claims nothing and holds no row of `emails`.
    expect((ada as { emails?: unknown[] }).emails ?? []).toEqual([])

    const atAddress = await donation(ADDRESS.toUpperCase())
    const elsewhere = await donation(`x${ADDRESS}`)
    const someoneElses = await donation(ADDRESS, other.id)
    const heldEvent = await seat('a', false, ada.id)
    const sameEvent = await seat('a')
    const freeEvent = await seat('b')
    const hosted = await seat('c', true)

    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: ada.id,
      overrideAccess: true,
    })
    // Queued with the change, run by the runner.
    expect(await getLink('donations', atAddress.id, 'donor')).toBeNull()
    await payload.jobs.run({ overrideAccess: true })

    expect(await getLink('donations', atAddress.id, 'donor')).toBe(ada.id)
    expect(await getLink('donations', elsewhere.id, 'donor')).toBeNull()
    expect(await getLink('donations', someoneElses.id, 'donor')).toBe(other.id)
    expect(await getLink('seats', heldEvent.id, 'holder')).toBe(ada.id)
    // A second seat at an event the account holds is refused, and left.
    expect(await getLink('seats', sameEvent.id, 'holder')).toBeNull()
    expect(await getLink('seats', freeEvent.id, 'holder')).toBe(ada.id)
    // `where` leaves the hosted seat out.
    expect(await getLink('seats', hosted.id, 'holder')).toBeNull()

    // The row's own address stands as it was written.
    const kept = (await payload.findByID({
      collection: 'donations' as never,
      depth: 0,
      id: atAddress.id,
      overrideAccess: true,
    })) as unknown as { email: string }
    expect(kept.email).toBe(ADDRESS.toUpperCase())
  })

  it('waits, and is tried again, until the account holds the address', async () => {
    const address = `late-${stamp}@pravaha-int.org`
    const late = await createUser(address, false)
    const atLate = await donation(address)
    // A claim run before the verifying write commits finds the address
    // not yet held: nothing is linked, and the job is left to retry.
    const early = await payload.jobs.queue({
      input: { addresses: [address], user: String(late.id) },
      overrideAccess: true,
      task: 'profileClaimRecords',
    } as never)
    await payload.jobs.run({ overrideAccess: true })
    expect(await getLink('donations', atLate.id, 'donor')).toBeNull()
    const retried = (await payload.findByID({
      collection: 'payload-jobs',
      depth: 0,
      id: early.id,
      overrideAccess: true,
    })) as unknown as { completedAt?: null | string; totalTried?: number }
    expect(retried.completedAt ?? null).toBeNull()
    expect(retried.totalTried).toBe(1)

    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: late.id,
      overrideAccess: true,
    })
    await payload.jobs.run({ overrideAccess: true })
    expect(await getLink('donations', atLate.id, 'donor')).toBe(late.id)
  })

  it('links, at the sweep, a row written at an address an account already holds', async () => {
    const address = `holder-${stamp}@pravaha-int.org`
    const holder = await createUser(address, true)
    const earlier = `earlier-${stamp}@pravaha-int.org`
    await createUser(earlier, true)
    // The verifications' own claims run, and find nothing yet.
    await payload.jobs.run({ overrideAccess: true })
    // Given signed out after the address was verified: no verification is
    // coming to claim it.
    const fresh = await donation(address.toUpperCase())
    const nobodys = await donation(`nobody-${stamp}@pravaha-int.org`)
    const old = await donation(earlier)
    await payload.db.updateOne({
      collection: 'donations' as never,
      data: { createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString() },
      id: old.id,
    })

    await payload.jobs.queue({
      input: {},
      overrideAccess: true,
      task: 'profileClaimNewRecords',
    } as never)
    await payload.jobs.run({ overrideAccess: true })
    expect(await getLink('donations', fresh.id, 'donor')).toBe(holder.id)
    expect(await getLink('donations', nobodys.id, 'donor')).toBeNull()
    // Written before the first sweep's day at an address it found nothing
    // new at: left for staff.
    expect(await getLink('donations', old.id, 'donor')).toBeNull()

    // A runner down for three days: the next sweep reads from its last
    // whole run, and links what was written meanwhile.
    await payload.kv.set(
      'profile:claimNewRecords:since',
      new Date(Date.now() - 3 * 86_400_000).toISOString(),
    )
    await payload.jobs.queue({
      input: {},
      overrideAccess: true,
      task: 'profileClaimNewRecords',
    } as never)
    await payload.jobs.run({ overrideAccess: true })
    expect(await getLink('donations', old.id, 'donor')).not.toBeNull()
    const mark = await payload.kv.get<string>('profile:claimNewRecords:since')
    expect(Date.now() - Date.parse(mark!)).toBeLessThan(60_000)
  })
})

describe('the sweep', () => {
  it('reads only the rows written since its last run, at an address it links', async () => {
    const address = `window-${stamp}@pravaha-int.org`
    const holder = await createUser(address, true)
    await payload.jobs.run({ overrideAccess: true })
    const old = await donation(address)
    await payload.db.updateOne({
      collection: 'donations' as never,
      data: {
        createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        donor: null,
      },
      id: old.id,
    })
    const fresh = await donation(address)
    await payload.kv.set(
      'profile:claimNewRecords:since',
      new Date(Date.now() - 60 * 60_000).toISOString(),
    )

    await payload.jobs.queue({
      input: {},
      overrideAccess: true,
      task: 'profileClaimNewRecords',
    } as never)
    await payload.jobs.run({ overrideAccess: true })
    expect(await getLink('donations', fresh.id, 'donor')).toBe(holder.id)
    expect(await getLink('donations', old.id, 'donor')).toBeNull()
  })
})
