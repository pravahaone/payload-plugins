import type { CollectionBeforeChangeHook } from 'payload'

import { normalizePhoneNumber, type PhoneRow } from '../../account/phones'
import type { User } from '../../types'

/**
 * Derives Better Auth's `phoneNumber` and `phoneNumberVerified` from the
 * verified primary `phones` row in the same write, as `syncPrimaryEmail`
 * does for email. Every write recomputes them, from the stored rows when it
 * carries none; erasure's `phones: []` clears both.
 */
export const syncPrimaryPhone: CollectionBeforeChangeHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  const rows: PhoneRow[] = Array.isArray(data.phones)
    ? data.phones
    : Array.isArray(originalDoc?.phones)
      ? originalDoc.phones
      : []

  const primary = rows.find((row) => row?.isPrimary && row?.verified)

  // The row's own E.164 hook runs later, as a field hook, so the number is
  // normalized here to match what will be stored.
  const primaryNumber = primary
    ? (normalizePhoneNumber(primary.number, req.payload) ?? primary.number)
    : null

  data.phoneNumber = primaryNumber
  data.phoneNumberVerified = Boolean(primary)

  // Payload has filled absent fields from the stored document, so the rule keys
  // on the stored preference: `sms` with no verified primary left goes back to
  // `email`, or the account would claim a channel with no number. A change to
  // `sms` without one was refused earlier by `assertVerifiedPhoneForSms`.
  if (!primary && originalDoc?.twoFactorOtpChannel === 'sms') {
    data.twoFactorOtpChannel = 'email'
  }

  return data
}
