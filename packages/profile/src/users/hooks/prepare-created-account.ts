import type { CollectionBeforeValidateHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { getClaimOwner } from '../../account/email-claim'
import { normalizeEmail } from '../../account/user-emails'
import type { User } from '../../types'

/**
 * Does for an account created for someone else through the collection what the
 * sign-up flows do for a new one: the address trimmed and lower-cased like
 * every other, and a refusal when any profile already holds the address
 * (`users.email` is unique, but a verified secondary lives in `users.emails`,
 * and Better Auth's claim guards never see a collection create). Named plainly,
 * as the asker may already find people. Only for a signed-in request: Better
 * Auth's creates, the seed and fixtures carry no user. `beforeValidate`, so
 * `email`'s unique check sees the stored form.
 */
export const prepareCreatedAccount: CollectionBeforeValidateHook<
  User
> = async ({ data, operation, req }) => {
  if (operation !== 'create' || !req.user || !data) return data
  if (typeof data.email !== 'string') return data

  const email = normalizeEmail(data.email)
  data.email = email

  if (email && (await getClaimOwner(email, req.payload))) {
    throw createRefusalError(
      409,
      'profile.refusals.addressHeld',
      'An account already holds that email address. Find that account; do not create another for the same person.',
    )
  }

  return data
}
