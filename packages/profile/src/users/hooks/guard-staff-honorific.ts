import type { CollectionBeforeValidateHook } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { updateUsers } from '../../access'
import { profileOptions } from '../../options'
import type { User } from '../../types'

/**
 * Refuses a member's own write, through Payload or Better Auth's
 * `/update-user`, that sets a title the app marked `staffOnly`; whoever may
 * edit the person in the admin panel, and a merge staff run, may set it. A
 * title already held is kept on any other save.
 */
export const guardStaffHonorific: CollectionBeforeValidateHook<User> = ({
  data,
  originalDoc,
  req,
}) => {
  const value = (data as { honorificPrefix?: unknown } | undefined)
    ?.honorificPrefix
  if (!data || typeof value !== 'string' || !value) return data
  if (value === originalDoc?.honorificPrefix) return data
  if (updateUsers(req) || req.context.mergingAccounts) return data
  const staffOnly = profileOptions(req.payload).honorifics.some(
    (title) => title.staffOnly && title.value === value,
  )
  if (staffOnly) {
    throw refuse(
      403,
      'profile.refusals.titleStaffOnly',
      'That title is given by staff. Ask us if it should be yours.',
    )
  }
  return data
}
