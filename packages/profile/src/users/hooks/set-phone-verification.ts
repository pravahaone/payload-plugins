import type { CollectionBeforeValidateHook } from 'payload'

import { canManageCredentials } from '../../access'
import { normalizePhoneNumber, type PhoneRow } from '../../account/phones'
import type { User } from '../../types'

/**
 * Re-derives each incoming `phones` row's verification fields from the stored
 * row, so a row-id swap cannot carry `verified` onto a number nobody proved: a
 * changed number, or a new row, is written unverified. A collection
 * `beforeValidate` hook, for `originalDoc` and to run before `isPrimary`'s
 * validate. It compares normalized numbers, since the E.164 hook runs later,
 * and lets through a holder of `manageCredentials` and
 * `req.context.phoneVerificationWrite`, which only `updatePhoneRows` sets.
 */
export const setPhoneVerification: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || !Array.isArray(data.phones)) return data

  if (req.context?.phoneVerificationWrite === true) return data
  if (canManageCredentials(req)) return data

  const stored: PhoneRow[] = Array.isArray(originalDoc?.phones)
    ? originalDoc.phones
    : []

  data.phones = data.phones.map((row) => {
    if (!row || typeof row !== 'object') return row

    const before = row.id
      ? stored.find((candidate) => candidate.id === row.id)
      : undefined

    const incomingNumber =
      typeof row.number === 'string'
        ? normalizePhoneNumber(row.number, req.payload)
        : undefined

    const unchangedNumber =
      before !== undefined &&
      incomingNumber !== undefined &&
      incomingNumber === before.number

    if (unchangedNumber) {
      // The stored verification stands, whatever the request carried.
      return {
        ...row,
        verified: Boolean(before.verified),
        verifiedAt: before.verifiedAt ?? null,
        verificationRequestedAt: before.verificationRequestedAt ?? null,
        // Only a verified row may be primary.
        isPrimary: before.verified ? Boolean(row.isPrimary) : false,
      }
    }

    // Unverified, and so not primary: a stale client's "make primary" is a
    // no-op, not a 400.
    return {
      ...row,
      verified: false,
      verifiedAt: null,
      verificationRequestedAt: null,
      isPrimary: false,
    }
  })

  return data
}
