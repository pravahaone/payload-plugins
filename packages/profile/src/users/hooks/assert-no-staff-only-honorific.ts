import type { CollectionBeforeValidateHook } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { canUpdateOtherUsers } from '../../access'
import { getProfileOptions } from '../../options'
import type { User } from '../../types'

/**
 * Refuses a member's own write, through Payload or Better Auth's
 * `/update-user`, that sets a title the app marked `staffOnly`; whoever may
 * edit the person in the admin panel, and a merge staff run, may set it. A
 * title already held is kept on any other save.
 */
export const assertNoStaffOnlyHonorific: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  const value = (data as { honorificPrefix?: unknown } | undefined)
    ?.honorificPrefix
  if (!data || typeof value !== 'string' || !value) return data
  if (value === originalDoc?.honorificPrefix) return data
  if (canUpdateOtherUsers(req) || req.context.mergingAccounts) return data
  const staffOnly = getProfileOptions(req.payload).honorifics.some(
    (title) => title.staffOnly && title.value === value,
  )
  if (staffOnly) {
    throw createRefusalError(
      403,
      'profile.refusals.titleStaffOnly',
      'That title is given by staff. Ask us if it should be yours.',
    )
  }
  return data
}
