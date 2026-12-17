import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import { requireUser } from '@pravahaone/shared/payload'

import { canReadDonations, isDonorAccount } from '../access/predicates'
import { getReceiptingEntity } from '../collections/donation-receipt'
import { isReceiptedByOrganization } from '../lib/receipt'
import { getAnnualDonations } from '../server/annual-donations'
import {
  getIssuerById,
  getIssuer,
  getIssuersByLocation,
  getSignatureImage,
} from '../server/issuer'
import { getAcknowledgment } from '../server/locations'
import { renderSignatureStamp } from '../server/signature-stamp'
import {
  computeAnnualLetterVerificationCode,
  computeDonationVerificationCode,
} from '../server/verification-code'
import type { Donation } from '../types'
import type { LegalEntity } from '../types.fallback'

// server-strings: unread — the letter download reads only whether the answer is ok

/**
 * What a letter is about, and the legal entity it is from: a receipt's
 * donation, or an annual letter's donor and year. An annual letter is per
 * legal entity per year.
 */
type LetterIdentity =
  | { donationId: string; entity: LegalEntity | null; type: 'donation' }
  | {
      donorId: string
      entity: LegalEntity | null
      type: 'annual'
      year: number
    }

/** Returns the letter the request asks for; throws where it may not have it. */
const resolveLetterIdentity = async (
  req: PayloadRequest,
): Promise<LetterIdentity> => {
  const params = req.searchParams
  const type = params.get('type')

  if (type === 'donation') {
    const id = params.get('id')
    if (!id) throw new APIError('Missing id.', 400)

    // Read as the plugin's type: an app with no generated types gets the
    // fallback type rather than Payload's untyped document.
    const donation = (await req.payload.findByID({
      id,
      collection: 'donations',
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
      req,
    })) as Donation | null
    if (!donation) throw new APIError('Donation not found.', 404)

    const isOwner =
      isDonorAccount(req) &&
      String(getId(donation.donor)) === String(req.user?.id)

    if (!isOwner && !canReadDonations(req)) {
      throw new APIError('Not authorized.', 403)
    }

    // A receipt, with its verification code and stamp, is for a donation
    // that completed.
    if (donation.status !== 'completed') {
      throw new APIError('This donation was not completed.', 422)
    }

    // A donation a giving platform or a donor-advised fund receipts has no
    // receipt of ours to stamp or verify.
    if (!isReceiptedByOrganization(donation)) {
      throw new APIError('This donation is receipted by someone else.', 422)
    }

    return {
      donationId: String(donation.id),
      // The entity entered on the donation, else its location's.
      entity: await getReceiptingEntity(req.payload, donation, {
        depth: 1,
        req,
      }),
      type: 'donation',
    }
  }

  if (type === 'annual') {
    // The signed-in user's own id, never a query parameter: whoever reads
    // every donation must still not fetch another donor's annual code or
    // stamp by naming them.
    const user = requireUser(req, 'donation.refusals.signInRequired')

    const yearParam = params.get('year')
    const year = yearParam ? Number.parseInt(yearParam, 10) : Number.NaN
    if (!Number.isInteger(year)) {
      throw new APIError('Invalid year.', 400)
    }

    // Which legal entity's letter: named by id, because a donor who donated to
    // locations of two entities in one year has two letters. None named is
    // the main location's entity, which in an app with one entity is the
    // only one there is.
    const entityParam = params.get('entity')
    let entity: LegalEntity | null
    if (entityParam) {
      entity = await getIssuerById(req.payload, entityParam, { depth: 1, req })
      if (!entity) {
        throw new APIError('Unknown legal entity.', 400)
      }
    } else {
      entity = await getIssuer(req.payload, null, { depth: 1, req })
    }

    // A letter exists only for a year the donor donated in: without this any
    // account could draw the signatory's stamp, and a code that verifies.
    // An account of another auth collection may share a donor's id.
    const donations = isDonorAccount(req)
      ? await getAnnualDonations(req, {
          donorId: user.id,
          entityId: entity ? String(entity.id) : null,
          entityIdOf: (await getIssuersByLocation(req.payload, req)).entityIdOf,
          year,
        })
      : []
    if (donations.length === 0) {
      throw new APIError('No completed donation that year.', 404)
    }

    return { donorId: String(user.id), entity, type: 'annual', year }
  }

  throw new APIError('Unknown or missing type.', 400)
}

const codeForIdentity = (secret: string, identity: LetterIdentity): string =>
  identity.type === 'donation'
    ? computeDonationVerificationCode(secret, identity.donationId)
    : computeAnnualLetterVerificationCode(
        secret,
        identity.donorId,
        identity.year,
        identity.entity ? String(identity.entity.id) : null,
      )

const donationLetterCodeEndpoint: Endpoint = {
  handler: async (req) => {
    const identity = await resolveLetterIdentity(req)
    return Response.json(
      { code: codeForIdentity(req.payload.secret, identity) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  },
  method: 'get',
  path: '/donation-letters/code',
}

const signatureStampEndpoint: Endpoint = {
  handler: async (req) => {
    const identity = await resolveLetterIdentity(req)
    const { entity } = identity
    let signatureBuffer: Buffer = Buffer.alloc(0)
    try {
      signatureBuffer = await getSignatureImage(req.payload, entity)
    } catch (error) {
      req.payload.logger.warn({
        err: error,
        msg: 'signature-stamp: failed to read the legal entity’s signature image, rendering without it.',
      })
    }

    const png = await renderSignatureStamp({
      code: codeForIdentity(req.payload.secret, identity),
      signatoryName: entity?.signatoryName ?? null,
      signatoryTitle: entity?.signatoryTitle ?? null,
      signatureBuffer,
    })

    // JSON with the PNG as a data URL, not a binary body: a binary body from
    // a Payload endpoint reaches the browser empty.
    return Response.json(
      { dataUrl: `data:image/png;base64,${png.toString('base64')}` },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  },
  method: 'get',
  path: '/donation-letters/signature-stamp',
}

/**
 * The `GET /api/donation-letters/identities` endpoint, which answers what the
 * account page needs to print a letter under the right letterhead: every legal
 * entity that issues the app's receipts, and which entity receives each
 * location's donations (by `getIssuersByLocation`). All of it is printed on
 * public documents; it asks for a sign-in because only the account page calls
 * it.
 */
const letterIdentitiesEndpoint: Endpoint = {
  handler: async (req) => {
    requireUser(req, 'donation.refusals.signInRequired')
    const { entities, entityIdOf, locations } = await getIssuersByLocation(
      req.payload,
      req,
    )
    return Response.json(
      {
        entities: entities.map((entity) => ({
          // What its letters say of goods or services given in return, in
          // English: the letters are written in English, and a letter is
          // never in two languages.
          acknowledgment: getAcknowledgment(entity),
          taxId: entity.taxId ?? null,
          id: String(entity.id),
          legalName: entity.legalName,
          mailingAddress: entity.mailingAddress ?? null,
          signatoryName: entity.signatoryName ?? null,
          signatoryTitle: entity.signatoryTitle ?? null,
        })),
        // A donation with no location on it is the main location's.
        fallbackEntity: entityIdOf(null),
        locations: locations.map((place) => ({
          entity: entityIdOf(place.id),
          id: String(place.id),
          name: place.name,
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  },
  method: 'get',
  path: '/donation-letters/identities',
}

/**
 * The endpoints behind the letter PDFs the donor's browser draws: the
 * verification code, which proves the server issued a letter, the signature
 * stamp, and the legal entities a letter can be from. An annual letter is
 * computed from `donations` and stored nowhere.
 */
export const donationLetterEndpoints: Endpoint[] = [
  donationLetterCodeEndpoint,
  letterIdentitiesEndpoint,
  signatureStampEndpoint,
]
