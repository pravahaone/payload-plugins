import { createHash } from 'node:crypto'

import type { CollectionSlug, Payload, PayloadRequest, Where } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { buildClosedNoticeKey } from '../auth/closed-account-notice'
import { buildMailTurnKeys } from '../auth/mail-turn'
import { buildWhichAddressKey } from '../auth/which-address'
import { getProfileOptions } from '../options'
import type { User } from '../types'
import { CLAIM_RECORDS_TASK } from './claim-records'
import { getAuthorshipRecordFields } from './records-registry'
import { buildErasureTombstone } from './tombstones'

/** The emailed-code kinds whose verification identifier names an address. */
const OTP_KINDS = ['sign-in', 'email-verification', 'forget-password']

/**
 * Returns a verification identifier as Better Auth stores it under
 * `storeIdentifier: 'hashed'`.
 */
const storedIdentifier = (identifier: string): string =>
  createHash('sha256').update(identifier).digest('base64url')

/** How far an erasure got: the step it was on when it stopped. */
export type ErasurePhase =
  | 'addresses'
  | 'credentials'
  | 'journal'
  | 'load'
  | 'notes'
  | 'scrub'

/** An erasure that stopped before its profile was scrubbed, or on the way. */
export class ErasureFailed extends Error {
  constructor(
    readonly phase: ErasurePhase,
    override readonly cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause))
  }
}

/**
 * Erases an account under GDPR Article 17, which unlike closing it cannot be
 * undone: the row stays as a tombstone, so references and records kept under
 * Article 17(3) hold, and its personal fields are cleared. Returns `null`
 * where the account does not exist; otherwise whether it was already erased
 * and the clean-up steps that failed. Run again, it repeats the clean-up.
 *
 * A `beforeChange` hook on `users` still sees the address in the write that
 * sets `erasedAt`, so another plugin clears its own rows there.
 */
export const eraseAccount = async ({
  id,
  payload,
  req,
}: {
  id: number | string
  payload: Payload
  /** Collects what other plugins' hooks cleared, for the journal entry. */
  req: PayloadRequest
}): Promise<null | { alreadyErased: boolean; failed: string[] }> => {
  let phase: ErasurePhase = 'load'
  try {
    return await erase()
  } catch (error) {
    throw new ErasureFailed(phase, error)
  }

  async function erase() {
    // Null only where there is no such row; a database fault throws.
    const user = (await payload.findByID({
      collection: 'users',
      id: String(id),
      depth: 0,
      disableErrors: true,
      // The row is usually closed, and Payload defaults to `trash: false`.
      trash: true,
      overrideAccess: true,
      req,
    })) as unknown as null | User
    if (!user) return null

    const alreadyErased = Boolean(user.erasedAt)
    const tombstone = buildErasureTombstone(user.id)
    // Read before the scrub replaces them, for the rows kept by address.
    const addresses = [
      user.email,
      ...(user.emails ?? []).map((row) => row.address),
    ].filter((address): address is string => Boolean(address))
    const failed: string[] = []
    // One request may erase several accounts in turn (the scheduled task).
    req.context.erasedAlso = []

    /**
     * Runs one clean-up step; a failure is logged and named in the result,
     * never fatal once the profile is cleared.
     */
    const step = async (name: string, run: () => Promise<unknown>) => {
      try {
        await run()
      } catch (error) {
        failed.push(name)
        payload.logger.error({
          err: error,
          msg: `Erase: failed ${name}`,
          userId: String(id),
        })
      }
    }

    if (!alreadyErased) {
      phase = 'scrub'

      // Arrays clear with `[]`: the Drizzle adapter throws on `null`.
      const now = new Date().toISOString()

      await payload.update({
        collection: 'users',
        id: String(id),
        data: {
          // Released at once, with no recovery window.
          email: tombstone,
          // Better Auth's `name` is NOT NULL, so it is replaced, not cleared.
          name: 'Erased user',
          givenName: null,
          additionalName: null,
          honorificPrefix: null,
          honorificSuffix: null,
          pronouns: null,
          gender: null,
          image: null,
          familyName: null,
          // `syncPrimaryEmail` skips the tombstone, so `emails` stays empty.
          emails: [],
          addresses: [],
          phones: [],
          // The restriction goes with the birthdate; the journal keeps that
          // one was applied.
          birthdate: null,
          minorRestrictedAt: null,
          deathDate: null,
          // Preferences, and the zone the device reported.
          preferredLocale: null,
          localeResetFrom: null,
          timezone: null,
          deviceTimezone: null,
          // The acceptance of the terms is about a person, so it goes too.
          termsAcceptedVersion: null,
          termsAcceptedAt: null,
          termsAcceptedVersionId: null,
          termsAcceptedLocale: null,
          termsAcceptedMinimumAge: null,
          // This side's edges only; an edge on another profile is theirs.
          relationships: [],
          // The invitations waiting, with the addresses they went to.
          relationshipInvitations: [],
          // Only where the app lists tiers, so the field exists.
          ...(getProfileOptions(payload).tiers.length > 0 ? { tiers: [] } : {}),
          // The evidence the request was honored.
          erasedAt: now,
          ...(user.deletedAt ? {} : { deletedAt: now }),
        },
        depth: 0,
        trash: true,
        overrideAccess: true,
        req,
      })
      // The encrypted field keeps, on a save, a stored birthdate no current
      // key opens; the adapter writes past its hook.
      await payload.db.updateOne({
        collection: 'users',
        data: { birthdate: null },
        id,
        req,
        returning: false,
      })
    }

    // Credentials, passkeys, sessions and the second factor's secret and
    // backup codes live outside the user row.
    phase = 'credentials'

    for (const collection of [
      'accounts',
      'passkeys',
      'sessions',
      'twoFactors',
    ] as const) {
      await step(`clearing ${collection}`, async () =>
        throwOnBulkErrors(
          await payload.delete({
            collection,
            where: { user: { equals: String(id) } },
            overrideAccess: true,
            req,
          }),
        ),
      )
    }

    // Better Auth's pending links and codes: a reset names the account, a
    // magic link the address in its value, and an emailed code the address
    // in its identifier, which is stored hashed.
    await step('clearing verifications', async () =>
      throwOnBulkErrors(
        await payload.delete({
          collection: 'verifications',
          where: {
            or: [
              { value: { equals: String(id) } },
              ...addresses.flatMap((address): Where[] => [
                { value: { contains: `"${address}"` } },
                {
                  identifier: {
                    in: OTP_KINDS.map((kind) =>
                      storedIdentifier(`${kind}-otp-${address}`),
                    ),
                  },
                },
              ]),
            ],
          },
          overrideAccess: true,
          req,
        }),
      ),
    )

    // Addresses being added and not yet confirmed go, and a merge
    // request's copy of the address becomes the tombstone: this side's,
    // and both of a completed merge's, whose deleted side was this person.
    phase = 'addresses'
    await step('clearing pending addresses', async () =>
      throwOnBulkErrors(
        await payload.delete({
          collection: 'pending-email-links',
          where: { owner: { equals: String(id) } },
          overrideAccess: true,
          req,
        }),
      ),
    )
    for (const [side, snapshot] of [
      ['survivor', 'survivorEmailSnapshot'],
      ['loser', 'loserEmailSnapshot'],
    ] as const) {
      await step(`clearing ${snapshot}`, async () =>
        throwOnBulkErrors(
          await payload.update({
            collection: 'user-merge-requests',
            where: { [side]: { equals: String(id) } },
            data: { [snapshot]: tombstone },
            depth: 0,
            overrideAccess: true,
            req,
          }),
        ),
      )
    }
    // The limits on emails a signed-out visitor can ask for are kept by
    // account, so an address given up before erasure is covered too.
    await step('clearing mail limits', async () => {
      await payload.kv.delete(buildWhichAddressKey(id))
      await payload.kv.delete(buildClosedNoticeKey(id))
      for (const key of buildMailTurnKeys(id)) await payload.kv.delete(key)
    })
    // A claim job waiting to run holds the addresses it was queued with;
    // the task exists where the app names records.
    if (getProfileOptions(payload).records.length > 0) {
      await step('clearing record claims', async () =>
        throwOnBulkErrors(
          await payload.delete({
            collection: 'payload-jobs',
            where: {
              and: [
                { taskSlug: { equals: CLAIM_RECORDS_TASK } },
                { 'input.user': { equals: String(id) } },
              ],
            },
            depth: 0,
            overrideAccess: true,
            req,
          }),
        ),
      )
    }
    await step('clearing a merged address', async () =>
      throwOnBulkErrors(
        await payload.update({
          collection: 'user-merge-requests',
          where: {
            and: [
              { survivor: { equals: String(id) } },
              { loser: { exists: false } },
            ],
          },
          data: { loserEmailSnapshot: tombstone },
          depth: 0,
          overrideAccess: true,
          req,
        }),
      ),
    )

    // Notes are deleted, and what the person sent while signed in (a form
    // submission); journal entries keep their event and date and lose their
    // `detail`, the one write to an existing journal row.
    phase = 'notes'
    await step('clearing notes', async () =>
      throwOnBulkErrors(
        await payload.delete({
          collection: 'user-notes',
          where: { user: { equals: String(id) } },
          overrideAccess: true,
          req,
        }),
      ),
    )
    for (const { collection, field } of getAuthorshipRecordFields(payload)) {
      await step(`clearing ${collection}`, async () =>
        throwOnBulkErrors(
          await payload.delete({
            collection: collection as CollectionSlug,
            where: { [field]: { equals: String(id) } } as Where,
            overrideAccess: true,
            req,
          }),
        ),
      )
    }

    phase = 'journal'
    await step('scrubbing journal detail', async () => {
      const entries = await payload.find({
        collection: 'user-journal',
        where: { user: { equals: String(id) } },
        depth: 0,
        limit: 0,
        pagination: false,
        overrideAccess: true,
        req,
      })

      for (const entry of entries.docs) {
        // The erasure's own entry names no personal data and says what
        // it covered: a rerun keeps it.
        if (entry.detailErased || entry.event === 'erased') continue

        await payload.update({
          collection: 'user-journal',
          id: entry.id,
          data: { detail: null, detailErased: true },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }
    })

    // Written after the scrub, once, and only once every step has run:
    // it says what was done, which a failed step has not. A rerun that
    // completes writes it then.
    const recorded = await payload.count({
      collection: 'user-journal',
      where: {
        and: [
          { user: { equals: String(id) } },
          { event: { equals: 'erased' } },
        ],
      },
      overrideAccess: true,
      req,
    })
    if (failed.length === 0 && recorded.totalDocs === 0) {
      await step('writing the journal entry', () =>
        payload.create({
          collection: 'user-journal',
          data: {
            // What this function did, then what other plugins' hooks on the
            // scrub's write say they did; a rerun names only its own.
            detail: [
              'Erased under GDPR Article 17. Name, gender, birthdate, email ' +
                'addresses, postal addresses, phones, relationships and ' +
                'preferences cleared; handle replaced; credentials, the ' +
                'second factor, pending sign-in links and codes, ' +
                'unconfirmed addresses, staff notes and form submissions ' +
                'sent while signed in deleted; earlier journal detail ' +
                'cleared. Staff documents kept as records.',
              ...((req.context.erasedAlso as string[] | undefined) ?? []).map(
                (done) => `Also: ${done}.`,
              ),
            ].join(' '),
            event: 'erased',
            user: user.id,
          },
          depth: 0,
          overrideAccess: true,
          req,
        }),
      )
    }

    return { alreadyErased, failed }
  }
}
