import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { withTransaction, throwOnBulkErrors } from '@pravahaone/shared/payload'

import type { User } from '../types'
import {
  normalizeRelationships,
  getRelationshipKey,
} from '../users/hooks/sync-inverse-relationships'
import { lockAccounts } from './lock-accounts'
import { listPhoneRows, updatePhoneRows } from './phones'
import { reassignRecords, getUserRecordFields } from './records-registry'
import { listEmailRows, updateEmailRows } from './user-emails'

/**
 * Returns a request of its own marked as merging accounts, so the user hooks
 * let a merge's write through; a nested write replaces the context, so a mark
 * on the caller's would outlive it.
 */
const merging = (req: PayloadRequest): PayloadRequest => {
  const marked = isolateObjectProperty(req, 'context')
  marked.context = { ...req.context, mergingAccounts: true }
  return marked
}

/** A merge stopped at a step, named in the message; nothing it did is kept. */
export class MergeAbortedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MergeAbortedError'
  }
}

/**
 * Returns a step of the merge that failed, as the merge's own error, with its
 * cause's words.
 */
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

// Moved below only where the survivor has no second factor, so the loop over
// `getUserRecordFields` skips it.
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

/**
 * Returns a postal address as a comparable line, so the same one is not added
 * twice.
 */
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

/** Returns the roles an app's `grants` rows name on an account, if any. */
const getRoles = (user: object): unknown[] => {
  const grants = (user as { grants?: unknown }).grants
  return Array.isArray(grants)
    ? grants.map((grant) => (grant as { role?: unknown } | null)?.role)
    : []
}

/**
 * Merges `loserId` into `survivorId` in one transaction on `req` (joined
 * where the caller started one), then deletes the loser. Call it only once
 * both accounts have confirmed the merge. The first step that fails throws
 * `MergeAbortedError`, naming the step, and nothing is kept.
 *
 * Every relationship to `users` that `getUserRecordFields` reads from the
 * config is moved, so a collection added later is covered. Sign-in methods
 * (`accounts`, `passkeys`) move; the loser's second factor moves only where
 * the survivor has none; the loser's sessions are deleted with it, so no
 * session keeps working under another account.
 *
 * Where the two accounts differ:
 * - roles (an app's `grants` rows) and tiers: the survivor's stay, and the
 *   loser's are returned in `fieldDifferences` to grant again by hand;
 * - the terms acceptance: the earlier one, whole;
 * - email addresses, postal addresses and phones: the loser's that the
 *   survivor lacks are added, never as its primary;
 * - names, birthdate, time zone, language: a value the survivor lacks is
 *   taken from the loser; where both differ, the survivor's stays and the
 *   loser's is returned in `fieldDifferences`;
 * - the password: the survivor's stays; else the loser's moves to it.
 */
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
    const getCredentialLogin = async (userId: string) =>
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
    const loserCredential = await getCredentialLogin(loserId)
    const survivorHasCredential = Boolean(await getCredentialLogin(survivorId))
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
  // `address` is unique across every profile's `emails`, so the loser's rows
  // are cleared before the survivor's are extended, or the index refuses the
  // write. They arrive with `isPrimary: false`: one primary row per profile.
  try {
    const loserEmails = await listEmailRows({
      payload,
      req,
      userId: loserId,
    })

    if (loserEmails.length > 0) {
      // Unverified too, or `syncPrimaryEmail` puts its sign-in address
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
              // An undo link would change an account that no longer exists.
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
      // Marked as a merge's, so the journal records no consent to texts as
      // given or ended: a number that moves keeps the one it holds.
      await updatePhoneRows({
        mutate: () => [],
        payload,
        req: merging(req),
        userId: loserId,
      })
      let added = 0
      await updatePhoneRows({
        mutate: (rows) => {
          const held = new Set(rows.map((row) => row.number))
          const incoming = loserPhones
            .filter((row) => !held.has(row.number))
            .map(({ id: _id, ...row }) => ({ ...row, isPrimary: false }))
          added = incoming.length
          // A number both held keeps the consent the merged row had.
          const given = new Map(
            loserPhones
              .filter((row) => row.smsConsent?.agreed)
              .map((row) => [row.number, row.smsConsent]),
          )
          const kept = rows.map((row) =>
            row.verified || row.smsConsent?.agreed || !given.has(row.number)
              ? row
              : { ...row, smsConsent: given.get(row.number) },
          )
          return added || kept.some((row, index) => row !== rows[index])
            ? [...kept, ...incoming]
            : rows
        },
        payload,
        req: merging(req),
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
  // The loser's own edges join the survivor's (no repeats, none to either
  // account); every other account's edge to the loser is pointed at the
  // survivor, and the survivor's own edge to the loser is dropped.
  try {
    const survivorEntries = normalizeRelationships(survivor.relationships)
    const loserEntries = normalizeRelationships(loser.relationships)
    const survivorKeys = new Set(survivorEntries.map(getRelationshipKey))

    const toAdd = loserEntries.filter(
      (entry) =>
        entry.relatedUser !== survivorId &&
        entry.relatedUser !== loserId &&
        !survivorKeys.has(getRelationshipKey(entry)),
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
    const fields = getUserRecordFields(payload).filter(
      ({ collection, field }) =>
        !EXCLUDED_FROM_GENERIC_REPOINT.has(`${collection}:${field}`),
    )

    for (const record of fields) {
      const count = await reassignRecords(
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

  // The loser's roles are not carried; they are returned, so staff can grant
  // them again where they should stand.
  const loserRoles = getRoles(loser)
  if (loserRoles.length > 0) {
    fieldDifferences.push({
      field: 'grants',
      loser: loserRoles,
      survivor: getRoles(survivor),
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

  // Deleted last, through Payload, so the hooks on `users` and the auth
  // adapter delete what still points at the loser: its sessions, and what
  // was discarded.
  await payload.delete({
    id: loserId,
    collection: 'users',
    overrideAccess: true,
    req: merging(req),
  })

  return {
    discarded,
    fieldDifferences,
    loserEmail,
    repointed,
    survivorId,
  }
}
