import type { CollectionBeforeValidateHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import type { PhoneRow } from '../../account/phones'
import type { User } from '../../types'

/**
 * Refuses a change to `twoFactorOtpChannel: 'sms'` without a verified primary
 * phone. A collection hook, as the rule reads the stored phones; after
 * `setPhoneVerification`, so rows the write carries are already re-derived. By
 * now Payload has filled absent fields from the stored document, so only a
 * stored non-`sms` turning `sms` is a request; a stored `sms` carried along is
 * `syncPrimaryPhone`'s to reset when the last number goes.
 */
export const assertVerifiedPhoneForSms: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
}) => {
  if (data?.twoFactorOtpChannel !== 'sms') return data
  if (originalDoc?.twoFactorOtpChannel === 'sms') return data

  const rows: PhoneRow[] = Array.isArray(data.phones)
    ? data.phones
    : Array.isArray(originalDoc?.phones)
      ? originalDoc.phones
      : []

  const hasVerifiedPrimary = rows.some((row) => row?.isPrimary && row?.verified)

  if (!hasVerifiedPrimary) {
    throw createRefusalError(
      400,
      'profile.refusals.textCodesNeedVerifiedPhone',
      'Text-message codes need a verified primary phone number first.',
    )
  }

  return data
}
