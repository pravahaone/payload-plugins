import type { CollectionBeforeValidateHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import type { User } from '../../types'

/** Returns whether a name part holds anything. */
const held = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0

/**
 * Refuses a write that would leave an account that has a first or a last
 * name with neither, whichever way it comes: Payload's PATCH or Better Auth's
 * `/update-user`, which writes through the same collection. An account that
 * never had one (a social sign-up carries only `name`) is left as it is, and
 * so is erasure's write. A part the write does not name is
 * read from the stored document.
 */
export const assertNameKept: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
}) => {
  if (!data || !originalDoc) return data
  if (!held(originalDoc.givenName) && !held(originalDoc.familyName)) {
    return data
  }
  if (data.erasedAt && !originalDoc.erasedAt) return data
  const given = 'givenName' in data ? data.givenName : originalDoc.givenName
  const family = 'familyName' in data ? data.familyName : originalDoc.familyName
  if (held(given) || held(family)) return data

  throw createRefusalError(
    400,
    'profile.refusals.nameRequired',
    'Your account needs a first or a last name.',
  )
}
