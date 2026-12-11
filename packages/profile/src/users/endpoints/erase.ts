import type { Endpoint } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import { erasureTombstone } from '../../account/tombstones'
import { profileOptions } from '../../options'

// server-strings: staff — an admin erases a user from the admin panel

/**
 * `POST /api/users/:id/erase`: Article 17 erasure, distinct from closure. The row survives as a tombstone, so references and records
 * kept under Art. 17(3) hold, and its personal fields are scrubbed. A
 * mailing module suppresses the address from a `beforeChange` hook on
 * `erasedAt`, which still sees it in the same write. Idempotent.
 */
export const eraseEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/erase',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    // The narrowest role: erasure is irreversible.
    if (!hasAnyPermission(req, 'eraseUsers')) {
      return Response.json(
        { error: 'Only an admin may erase a user.' },
        { status: 403 },
      )
    }

    if (!id)
      return Response.json({ error: 'Missing user id.' }, { status: 400 })

    // The erasure is not atomic, and Payload's REST layer masks and does not
    // log a throw that escapes a handler, so the phase reached is reported.
    let phase:
      | 'addresses'
      | 'credentials'
      | 'journal'
      | 'load'
      | 'notes'
      | 'scrub' = 'load'

    try {
      return await erase()
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: `Erase FAILED during "${phase}": the profile may be PARTIALLY erased`,
        phase,
        userId: id,
      })

      // Only an admin reaches here and must act on the cause, so the
      // message is returned; the stack is not.
      const detail = error instanceof Error ? error.message : String(error)

      return Response.json(
        {
          error: `Erasure failed during "${phase}" and may be incomplete. Re-run once the cause is fixed — erase is idempotent.`,
          detail,
          phase,
        },
        { status: 500 },
      )
    }

    async function erase(): Promise<Response> {
      let user

      try {
        user = await payload.findByID({
          collection: 'users',
          id: String(id),
          depth: 0,
          // The row is usually closed, and Payload defaults to `trash: false`.
          trash: true,
          overrideAccess: true,
          req,
        })
      } catch {
        return Response.json({ error: 'User not found.' }, { status: 404 })
      }

      // An erasure already written runs its clean-up again: each step is
      // idempotent, and one that failed the first time gets another go.
      const alreadyErased = Boolean(user.erasedAt)
      const tombstone = erasureTombstone(user.id)
      const failed: string[] = []

      /** One clean-up step, logged and named in the answer when it fails, never fatal once the profile is scrubbed. */
      const step = async (name: string, run: () => Promise<unknown>) => {
        try {
          await run()
        } catch (error) {
          failed.push(name)
          payload.logger.error({
            err: error,
            msg: `Erase: failed ${name}`,
            userId: id,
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
            // `mirrorPrimaryEmail` skips the tombstone, so `emails` stays empty.
            emails: [],
            addresses: [],
            phones: [],
            // The restriction goes with the birthdate; the journal keeps that
            // one was applied.
            birthdate: null,
            minorRestrictedAt: null,
            // This side's edges only; an edge on another profile is theirs.
            relationships: [],
            // Only where the site lists tiers, so the field exists.
            ...(profileOptions(payload).tiers.length > 0 ? { tiers: [] } : {}),
            // The evidence the request was honored.
            erasedAt: now,
            ...(user.deletedAt ? {} : { deletedAt: now }),
          },
          depth: 0,
          trash: true,
          overrideAccess: true,
          req,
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

      // Notes are deleted; journal entries keep their event and date and
      // lose their `detail`, the one write to an existing journal row.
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
              // What this endpoint did, then what other modules' hooks on
              // the scrub's write say they did; a rerun names only its own.
              detail: [
                'Erased under GDPR Article 17. Name, gender, birthdate, email ' +
                  'addresses, postal addresses, phones and relationships ' +
                  'cleared; handle replaced; credentials, the second factor, ' +
                  'unconfirmed addresses and staff notes deleted; earlier ' +
                  'journal detail cleared. Staff documents kept as records.',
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

      if (failed.length > 0) {
        return Response.json(
          {
            error: `Erasure is incomplete: ${failed.join(', ')} failed. Re-run once the cause is fixed — erase is idempotent.`,
            failed,
          },
          { status: 500 },
        )
      }

      payload.logger.info({ msg: 'User erased under Article 17', userId: id })

      // answer: whether the erasure was already written, naming no account
      return Response.json(
        alreadyErased ? { alreadyErased: true, ok: true } : { ok: true },
      )
    }
  },
}
