import type { Endpoint } from 'payload'

import { requireUser } from '@pravahaone/shared/payload'

import { countProfileRecords } from '../../account/records-registry'

/**
 * The `GET /api/users/account-deletion-impact` endpoint, which answers what
 * the caller's own profile would lose if closed, for the page to show before
 * a password is typed. It counts with `countProfileRecords`, the scan that
 * `hasAnyProfileRecords` and record reassignment use, so the warning matches
 * what they treat as something to lose.
 */
export const accountDeletionImpactEndpoint: Endpoint = {
  method: 'get',
  path: '/account-deletion-impact',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const counts = await countProfileRecords(payload, user.id)

    // answer: counts of the caller's own records
    return Response.json({ counts })
  },
}
