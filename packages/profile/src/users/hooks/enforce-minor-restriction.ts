import type { CollectionAfterChangeHook } from 'payload'

import { decryptValue, isEncrypted } from '@pravahaone/payload-fields/encrypted'

import { memberPolicy } from '../../account/member-policy'
import { ageStatus, parseBirthdate } from '../../lib/birthdate'
import { profileOptions } from '../../options'
import type { User } from '../../types'

/**
 * Sets `minorRestrictedAt` and journals it when a saved birthdate falls under
 * `memberPolicy.ageOfMajority`. Sign-in, data-subject rights and the
 * birthdate stay.
 * `afterChange`, since Payload applies field access after a `beforeChange` hook
 * and would drop the staff-only flag from a member's own save. Both writes
 * share the save's transaction, so neither failure is caught.
 */
export const enforceMinorRestriction: CollectionAfterChangeHook<User> = async ({
  doc,
  previousDoc,
  req,
}) => {
  const { payload } = req

  // The nested update sets it, which ends the recursion. `doc` is read as
  // the caller, and a member cannot read the flag, so the stored one stands
  // in for it then.
  const restrictedAt =
    doc && 'minorRestrictedAt' in doc
      ? doc.minorRestrictedAt
      : previousDoc?.minorRestrictedAt
  if (restrictedAt) return doc

  if (doc?.erasedAt) return doc

  const policy = memberPolicy(payload)

  if (!policy.restrictMinorAccounts) return doc

  // The field's `afterRead` normally decrypts first; ciphertext is decrypted
  // here in case Payload's order changes.
  const stored =
    typeof doc.birthdate === 'string' && isEncrypted(doc.birthdate)
      ? decryptValue(
          doc.birthdate,
          payload,
          profileOptions(payload).crypto.encryptionKeys,
        )
      : doc.birthdate

  const status = ageStatus(parseBirthdate(stored), policy.minimumAgeYears)

  // Only `minor` acts, never `unknown`, which is most members.
  if (status !== 'minor') return doc

  const now = new Date().toISOString()

  await payload.update({
    collection: 'users',
    id: doc.id,
    data: {
      minorRestrictedAt: now,
    },
    // The flag is staff-only, and the caller is usually the member.
    depth: 0,
    overrideAccess: true,
    trash: true,
    req,
  })

  // The entry never carries the birthdate.
  await payload.create({
    collection: 'user-journal',
    data: {
      detail:
        `Account flagged as under the configured minimum age of ` +
        `${policy.minimumAgeYears}. Marketing consent withdrawn on every ` +
        `tag; sign-in and data-subject rights are unaffected. Clearing ` +
        `the flag is a staff decision — record why in a second entry.`,
      event: 'age-restricted',
      user: doc.id,
    },
    depth: 0,
    overrideAccess: true,
    req,
  })

  payload.logger.info({
    msg: 'Minor restriction applied',
    userId: doc.id,
  })

  return doc
}
