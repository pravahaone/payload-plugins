import type { Endpoint } from 'payload'

import { requireUser } from '@pravahaone/shared/payload'

import { getOptionalSteps } from '../../account/get-optional-steps'

/**
 * The `GET /api/users/optional-steps` endpoint, which answers the signed-in
 * member's optional steps as data: the rows in order (id, done or not, text
 * as message keys, where to act), the first open one, and the facts they
 * were read from. A page, a mail and an app read this one answer, so none
 * works the list out for itself. `?locale=` names the language the links
 * are written for, the app's default otherwise.
 */
export const optionalStepsEndpoint: Endpoint = {
  method: 'get',
  path: '/optional-steps',
  handler: async (req) => {
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const answer = await getOptionalSteps(req.payload, {
      locale: req.query.locale,
      userId: user.id,
    })
    // An account removed since the session was read is nobody's.
    if (!answer) requireUser({ user: null }, 'profile.refusals.signInRequired')

    // answer: the caller's own optional steps
    return Response.json(answer)
  },
}
