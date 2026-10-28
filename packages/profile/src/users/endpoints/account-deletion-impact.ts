import type { Endpoint } from 'payload'

import { signInRequired } from '@pravahaone/shared/payload'

import { profileRecordCounts } from '../../account/records-registry'

/**
 * `GET /api/users/account-deletion-impact`: what the caller's own profile
 * stands to lose, shown on the delete-account page before a password is
 * typed.
 *
 * A thin read-only wrapper around `profileRecordCounts`, the same mechanical
 * scan of the records registry that `hasAnyProfileRecords` and the
 * reassignment endpoint rely on, so the warning cannot drift from what those
 * gates treat as "this profile has something to lose". A hand-written list of
 * record types would.
 *
 * Self-service, GET, no request body: reads `req.user`, nothing else.
 */
export const accountDeletionImpactEndpoint: Endpoint = {
  method: 'get',
  path: '/account-deletion-impact',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const counts = await profileRecordCounts(payload, user.id)

    // answer: counts of the caller's own records
    return Response.json({ counts })
  },
}
