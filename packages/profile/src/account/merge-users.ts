import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { withTransaction, throwOnBulkErrors } from '@pravahaone/shared/payload'

import type { User } from '../types'
import {
  normalizeRelationships,
  relationshipKeyOf,
} from '../users/hooks/mirror-relationship-inverse'
import { lockAccounts } from './lock-accounts'
import { listPhoneRows, updatePhoneRows } from './phones'
import { repointRecords, userRecordFields } from './records-registry'
import { listEmailRows, updateEmailRows } from './user-emails'

/**
 * A request of its own marked as merging accounts, so the user hooks let a
 * merge's write through; a nested write replaces the context, so a mark on
 * the caller's would outlive it.
 */
const merging = (req: PayloadRequest): PayloadRequest => {
  const marked = isolateObjectProperty(req, 'context')
  marked.context = { ...req.context, mergingAccounts: true }
  return marked
}

/**
 * The merge engine for duplicate accounts. Called only after
 * `executeMergeEndpoint` has confirmed both accounts consented (see the
 * `user-merge-requests` collection header for that half). Everything here
 * assumes ownership is already proven; this file's job is to do the
 * repointing correctly and completely.
 *
 * A merge that misses a collection silently orphans data. This walks
 * `userRecordFields()` from `records-registry.ts`, which is derived from
 * the live Payload config rather than hand-kept, so a newly registered
 * user-referencing collection is covered automatically. `relationships`
 * (an array field mirrored on both people) is marked out of the registry
 * and gets its own explicit handling below.
 *
 * Two collections and one array are handled explicitly, not via the generic
 * loop, each documented at its own step: `accounts`/`passkeys` (excluded
 * from the registry as identity plumbing, but a merge specifically wants to
 * move sign-in methods), `twoFactors` (in the registry, but needs conditional
 * handling the registry's blind repoint cannot express), and `users.emails`
 * (an array field on the profile itself, invisible to the registry's
 * relationship scan, and a merge folds every address in as a secondary).
 * `sessions` is the one collection left untouched in either sense: excluded
 * from the registry and not explicitly repointed, so the loser's live
 * sessions are destroyed by the `beforeDelete` cascade rather than carried
 * over. A signed-in session under the account being absorbed must not
 * silently keep working under a different identity.
 *
 * One transaction (`withTransaction`, joined where the caller started one):
 * the first step that fails throws `MergeAbortedError`, naming the step,
 * and every step before it rolls back with it, the loser's deletion last of
 * all. A failed merge leaves both accounts as they were.
 *
 * Field-conflict rules:
 *   - grants: the survivor's own, and none of the loser's. Only a superuser
 *     assigns roles, and a merge is not one: whoever
 *     runs it must not be able to hand an account a role by merging another
 *     into it. `fieldDifferences` shows what the loser held, to grant again.
 *   - tiers: the survivor's own, as with grants; `fieldDifferences` shows
 *     the loser's, for staff to set again where they should stand.
 *   - termsAccepted*: the earlier acceptance survives, whole.
 *   - Postal addresses and phones: the loser's that the survivor lacks are
 *     added to it, never as its primary.
 *   - The single values in `PROFILE_FIELDS` (names, birthdate, zone,
 *     language): one the survivor lacks is filled from the loser; where both
 *     have one and they differ, the survivor's stands and `fieldDifferences`
 *     carries the loser's, for the journal, so staff can copy it by hand.
 *   - A password: the survivor's own stands and the loser's is dropped;
 *     else the loser's is re-keyed to the survivor, so it still signs in.
 *   - Everything else on the loser's row goes with it.
 */

/** A merge stopped at a step, named in the message; nothing it did is kept. */
export class MergeAbortedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MergeAbortedError'
  }
}

/** A step of the merge that failed, as the merge's own error, with its cause's words. */
const aborted = (step: string, error: unknown): MergeAbortedError =>
  new MergeAbortedError(
    `Failed ${step}: ${error instanceof Error ? error.message : String(error)}`,
  )

type MergeResult = {
  discarded: string[]
  fieldDifferences: { field: string; loser: unknown; survivor: unknown }[]
  loserEmail: string
  repointed: string[]
  survivorId: string
}

// Handled explicitly below, conditionally; excluded from the generic loop so
// it is never also blindly repointed. The only registry-covered field that
// needs this: accounts/passkeys/sessions are already excluded from
// `userRecordFields()` itself, so they never reach this filter.
const EXCLUDED_FROM_GENERIC_REPOINT = new Set(['twoFactors:user'])

const PROFILE_FIELDS = [
  'givenName',
  'additionalName',
  'familyName',
  'honorificPrefix',
  'honorificSuffix',
  'pronouns',
  'gender',
  'birthdate',
  'image',
  'timezone',
  'preferredLocale',
] as const

const hasValue = (value: unknown): boolean =>
  value !== null && value !== undefined && value !== ''

/** A postal address as a comparable line, so the same one is not added twice. */
const addressKey = (row: NonNullable<User['addresses']>[number]): string =>
  [row.streetAddress, row.extendedAddress, row.postalCode, row.country]
    .map((part) =>
      String(part ?? '')
        .trim()
        .toLowerCase(),
    )
    .join('|')

type MergeArgs = {
  loserId: string
  payload: Payload
  req: PayloadRequest
  survivorId: string
}

/** The roles a site's grant rows name on an account, where it keeps them. */
const rolesOf = (user: object): unknown[] => {
  const grants = (user as { grants?: unknown }).grants
  return Array.isArray(grants)
    ? grants.map((grant) => (grant as { role?: unknown } | null)?.role)
    : []
}

/** Merge `loserId` into `survivorId`, in one transaction on `req`. */
export const mergeUsers = (args: MergeArgs): Promise<MergeResult> =>
  withTransaction(args.req, () => merge(args))

const merge = async ({
  loserId,
  payload,
  req,
  survivorId,
}: MergeArgs): Promise<MergeResult> => {
  const repointed: string[] = []
  const discarded: string[] = []

  // Both rows are taken before either is read: what is read here is
  // written back to the survivor's lists later, so a write to either made
  // meanwhile waits for the merge instead of being undone by it.
  await lockAccounts(req, [survivorId, loserId])
  const survivor = (await payload.findByID({
    id: survivorId,
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    req,
  })) as User
  const loser = (await payload.findByID({
    id: loserId,
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    req,
  })) as User

  const loserEmail = loser.email

  // --- Field-conflict rules -------------------------------------------
  try {
    const survivorTermsAtMs = survivor.termsAcceptedAt
      ? new Date(survivor.termsAcceptedAt).getTime()
      : undefined
    const loserTermsAtMs = loser.termsAcceptedAt
      ? new Date(loser.termsAcceptedAt).getTime()
      : undefined

    // The acceptance moves whole: its version, text, language and age.
    const earlier =
      loserTermsAtMs !== undefined &&
      (survivorTermsAtMs === undefined || loserTermsAtMs < survivorTermsAtMs)
        ? loser
        : survivor

    // A merge carries an acceptance; it journals none.
    await payload.update({
      id: survivorId,
      collection: 'users',
      data: {
        termsAcceptedAt: earlier.termsAcceptedAt,
        termsAcceptedLocale: earlier.termsAcceptedLocale,
        termsAcceptedMinimumAge: earlier.termsAcceptedMinimumAge,
        termsAcceptedVersion: earlier.termsAcceptedVersion,
        termsAcceptedVersionId: earlier.termsAcceptedVersionId,
      },
      depth: 0,
      overrideAccess: true,
      req: merging(req),
    })
  } catch (error) {
    throw aborted('applying field-conflict rules', error)
  }

  // --- the password: one per account ----------------------------------
  // Better Auth reads one credential row per user; the survivor's stands,
  // else the loser's moves with its `accountId` (the user's id) re-keyed.
  try {
    const credentialOf = async (userId: string) =>
      (
        (
          await payload.find({
            collection: 'accounts',
            depth: 0,
            overrideAccess: true,
            pagination: false,
            req,
            where: { user: { equals: userId } },
          })
        ).docs as { id: number | string; providerId?: string }[]
      ).find((row) => row.providerId === 'credential')
    const loserCredential = await credentialOf(loserId)
    const survivorHasCredential = Boolean(await credentialOf(survivorId))
    if (loserCredential && survivorHasCredential) {
      await payload.delete({
        collection: 'accounts',
        depth: 0,
        id: loserCredential.id,
        overrideAccess: true,
        req,
      })
      discarded.push('accounts: the loser’s password - the survivor has one')
    } else if (loserCredential) {
      await payload.update({
        collection: 'accounts',
        data: { accountId: survivorId },
        depth: 0,
        id: loserCredential.id,
        overrideAccess: true,
        req,
      })
    }
  } catch (error) {
    throw aborted('handling the password', error)
  }

  // --- accounts / passkeys: unconditional repoint ----------------------
  // There is no one-account-per-provider cap, so there is no provider
  // collision to resolve here: every row simply moves.
  for (const collection of ['accounts', 'passkeys'] as const) {
    try {
      const result = throwOnBulkErrors(
        await payload.update({
          collection,
          data: { user: survivorId },
          where: { user: { equals: loserId } },
          overrideAccess: true,
          req,
        }),
      )
      if (result.docs.length > 0) {
        repointed.push(`${collection}: ${result.docs.length} row(s)`)
      }
    } catch (error) {
      throw aborted(`repointing ${collection}`, error)
    }
  }

  // --- twoFactors: conditional - survivor's own 2FA wins ---------------
  try {
    const survivorHasTwoFactor = await payload.count({
      collection: 'twoFactors',
      where: { user: { equals: survivorId } },
      overrideAccess: true,
      req,
    })

    if (survivorHasTwoFactor.totalDocs === 0) {
      const moved = throwOnBulkErrors(
        await payload.update({
          collection: 'twoFactors',
          data: { user: survivorId },
          where: { user: { equals: loserId } },
          overrideAccess: true,
          req,
        }),
      )
      if (moved.docs.length > 0) {
        await payload.update({
          id: survivorId,
          collection: 'users',
          data: { twoFactorEnabled: true },
          depth: 0,
          overrideAccess: true,
          req,
        })
        repointed.push('twoFactors: moved to survivor (had none)')
      }
    } else {
      discarded.push(
        'twoFactors: loser’s 2FA discarded - survivor already has one enrolled',
      )
    }
  } catch (error) {
    throw aborted('handling twoFactors', error)
  }

  // --- users.emails: always fold in, as secondary (non-primary) rows ----
  // `address` is globally unique across every profile's `emails` array, so
  // a loser row can never already exist on the survivor. Force
  // `isPrimary: false` on the way over: the survivor already has its own
  // primary row, and "exactly one true row per profile" is an invariant of
  // the email group field.
  //
  // Order matters under the unique index: the loser's array is cleared
  // first, then the survivor's is extended, both in the same transaction via
  // `req`. The other way round, the index sees the same address on two
  // parents mid-flight and rejects the write.
  try {
    const loserEmails = await listEmailRows({
      payload,
      req,
      userId: loserId,
    })

    if (loserEmails.length > 0) {
      // Unverified too, or `mirrorPrimaryEmail` puts its sign-in address
      // straight back; the loser is deleted at the end either way.
      await updateEmailRows({
        extra: { emailVerified: false },
        mutate: () => [],
        payload,
        req,
        userId: loserId,
      })

      await updateEmailRows({
        mutate: (rows) => {
          const held = new Set(rows.map((row) => row.address))
          const incoming = loserEmails
            .filter((row) => !held.has(row.address))
            .map((row) => ({
              ...row,
              isPrimary: false,
              // A revert capability is a link back into the loser's identity
              // change, which no longer exists as an account. Never carry it.
              revertTokenHash: null,
              revertTokenExpiresAt: null,
            }))
          return incoming.length ? [...rows, ...incoming] : rows
        },
        payload,
        req,
        userId: survivorId,
      })

      repointed.push(
        `users.emails: ${loserEmails.length} address(es), as secondary`,
      )
    }
  } catch (error) {
    throw aborted('folding in users.emails', error)
  }

  // --- phones: the loser's numbers the survivor lacks, never primary ----
  // Cleared from the loser first: Better Auth's `phoneNumber` mirrors a
  // verified primary and is unique across accounts.
  try {
    const loserPhones = await listPhoneRows({ payload, req, userId: loserId })
    if (loserPhones.length > 0) {
      await updatePhoneRows({ mutate: () => [], payload, req, userId: loserId })
      let added = 0
      await updatePhoneRows({
        mutate: (rows) => {
          const held = new Set(rows.map((row) => row.number))
          const incoming = loserPhones
            .filter((row) => !held.has(row.number))
            .map(({ id: _id, ...row }) => ({ ...row, isPrimary: false }))
          added = incoming.length
          return added ? [...rows, ...incoming] : rows
        },
        payload,
        req,
        userId: survivorId,
      })
      if (added > 0) repointed.push(`phones: ${added} number(s), not primary`)
    }
  } catch (error) {
    throw aborted('folding in phones', error)
  }

  // --- the rest of the profile: addresses, and single values ------------
  const fieldDifferences: MergeResult['fieldDifferences'] = []
  try {
    const data: Record<string, unknown> = {}
    const held = new Set((survivor.addresses ?? []).map(addressKey))
    const addresses = (loser.addresses ?? [])
      .filter((row) => !held.has(addressKey(row)))
      .map(({ id: _id, ...row }) => ({ ...row, isPrimary: false }))
    if (addresses.length > 0) {
      data.addresses = [...(survivor.addresses ?? []), ...addresses]
      repointed.push(`addresses: ${addresses.length} postal address(es)`)
    }
    for (const field of PROFILE_FIELDS) {
      const survivorValue = survivor[field]
      const loserValue = loser[field]
      if (!hasValue(loserValue)) continue
      if (!hasValue(survivorValue)) {
        data[field] = loserValue
        repointed.push(`${field}: filled from the loser`)
      } else if (survivorValue !== loserValue) {
        fieldDifferences.push({
          field,
          loser: loserValue,
          survivor: survivorValue,
        })
      }
    }
    if (Object.keys(data).length > 0) {
      // Staff run a merge: a title only staff give moves with it.
      await payload.update({
        id: survivorId,
        collection: 'users',
        data,
        depth: 0,
        overrideAccess: true,
        req: merging(req),
      })
    }
  } catch (error) {
    throw aborted('folding in the profile', error)
  }

  // --- relationships: array field, invisible to the generic scan -------
  // Two halves: (1) fold the loser's own edges into the survivor's array
  // (deduped, self-edges to either account dropped), which naturally fires
  // `mirrorRelationshipInverse` for any genuinely new edge; (2) find every
  // other user whose array points at the loser and repoint those entries to
  // the survivor instead (deduped against an edge that may already exist
  // there), including the survivor's own array if it already held an edge
  // pointing at the loser (dropped there, not repointed; a
  // self-relationship is meaningless).
  try {
    const survivorEntries = normalizeRelationships(survivor.relationships)
    const loserEntries = normalizeRelationships(loser.relationships)
    const survivorKeys = new Set(survivorEntries.map(relationshipKeyOf))

    const toAdd = loserEntries.filter(
      (entry) =>
        entry.relatedUser !== survivorId &&
        entry.relatedUser !== loserId &&
        !survivorKeys.has(relationshipKeyOf(entry)),
    )

    if (toAdd.length > 0) {
      await payload.update({
        id: survivorId,
        collection: 'users',
        data: {
          relationships: [...(survivor.relationships ?? []), ...toAdd],
        },
        // Moved, not recorded anew: nobody is mailed.
        context: { relationshipsMoved: true },
        depth: 0,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })
      repointed.push(`relationships: ${toAdd.length} edge(s) from the loser`)
    }

    // A closed account pointing at the loser is in the trash, and would
    // otherwise keep the loser's row from being deleted.
    const pointingAtLoser = await payload.find({
      collection: 'users',
      where: { 'relationships.relatedUser': { equals: loserId } },
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
      trash: true,
    })

    let othersRepointed = 0

    for (const { id: otherId } of pointingAtLoser.docs) {
      // Read again once its row is taken: its list is written back whole.
      await lockAccounts(req, [otherId])
      const other = (await payload.findByID({
        id: otherId,
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        req,
        trash: true,
      })) as User
      const currentEntries = other.relationships ?? []
      let changed = false

      type RelationshipRow = NonNullable<User['relationships']>[number]
      const nextEntries = currentEntries.flatMap((raw): RelationshipRow[] => {
        const [normalized] = normalizeRelationships([raw])
        if (normalized?.relatedUser !== loserId) return [raw]

        changed = true

        if (other.id === survivorId) {
          // The survivor pointing at the account being absorbed into
          // itself: drop, not repoint.
          return []
        }

        const alreadyHasSurvivorEdge = currentEntries.some((candidate) => {
          const [candidateNormalized] = normalizeRelationships([candidate])
          return (
            candidateNormalized?.type === normalized.type &&
            candidateNormalized.relatedUser === survivorId
          )
        })

        return alreadyHasSurvivorEdge
          ? []
          : [{ ...raw, relatedUser: survivorId }]
      })

      if (!changed) continue

      await payload.update({
        id: other.id,
        collection: 'users',
        data: { relationships: nextEntries },
        context: { relationshipsMoved: true },
        depth: 0,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
        trash: true,
      })

      if (other.id !== survivorId) othersRepointed += 1
    }

    if (othersRepointed > 0) {
      repointed.push(
        `relationships: repointed on ${othersRepointed} other user(s)`,
      )
    }
  } catch (error) {
    throw aborted('repointing relationships', error)
  }

  // --- Everything else: the generic, config-derived registry -----------
  try {
    const fields = userRecordFields(payload).filter(
      ({ collection, field }) =>
        !EXCLUDED_FROM_GENERIC_REPOINT.has(`${collection}:${field}`),
    )

    for (const record of fields) {
      const count = await repointRecords(
        payload,
        record,
        loserId,
        survivorId,
        req,
      )
      if (count > 0) {
        repointed.push(`${record.collection}.${record.field}: ${count} row(s)`)
      }
    }
  } catch (error) {
    throw aborted('during the generic registry repoint', error)
  }

  // The loser's roles are not carried (see the rules above); say what they
  // were, so a superuser can grant them again if they should stand.
  const loserRoles = rolesOf(loser)
  if (loserRoles.length > 0) {
    fieldDifferences.push({
      field: 'grants',
      loser: loserRoles,
      survivor: rolesOf(survivor),
    })
  }
  const loserTiers = (loser as { tiers?: string[] }).tiers ?? []
  if (loserTiers.length > 0) {
    fieldDifferences.push({
      field: 'tiers',
      loser: loserTiers,
      survivor: (survivor as { tiers?: string[] }).tiers ?? [],
    })
  }

  // --- Delete the loser through Payload, only now that every repoint ----
  // step above succeeded. This triggers the users `beforeDelete` cascade
  // (accounts/sessions/passkeys/twoFactors/user-journal/user-notes/
  // pending-email-links), which by this point should only find `sessions`
  // and anything explicitly discarded still pointing at the loser.
  await payload.delete({
    id: loserId,
    collection: 'users',
    overrideAccess: true,
    req,
  })

  return {
    discarded,
    fieldDifferences,
    loserEmail,
    repointed,
    survivorId,
  }
}
