import type { Endpoint } from 'payload'

import { refusalResponse, signInRequired } from '@pravahaone/shared/payload'

import {
  termsAcceptance,
  type TermsVersionSource,
} from '../../auth/terms-acceptance'

/**
 * `POST /api/users/accept-terms`: records that the signed-in user accepts the
 * published terms. The terms fields carry `profile.manageCredentials` access so a
 * member cannot forge an acceptance by editing their own record; this is the
 * one way through, and the server picks the version, reading the published
 * terms as the signup hook does: a client that could name one could name any.
 * It records what the signup records (`termsAcceptance`), the minimum age
 * the prompt states included.
 */
export const acceptTermsEndpoint = (
  currentTermsVersion: TermsVersionSource,
): Endpoint => ({
  method: 'post',
  path: '/accept-terms',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const terms = await currentTermsVersion(payload)

    if (!terms) {
      // Nothing published to accept: a well-formed request the app cannot
      // honor, so a 409 the client does not retry, not a 500.
      return refusalResponse(
        409,
        'profile.refusals.noTermsToAccept',
        'There is no published terms document to accept.',
      )
    }

    await payload.update({
      collection: 'users',
      id: user.id,
      data: termsAcceptance(payload, terms, req.headers),
      depth: 0,
      overrideAccess: true,
      // The request's own transaction and context, not a new one.
      req,
    })

    // answer: the terms version accepted
    return Response.json({ version: terms.version })
  },
})
