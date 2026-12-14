import { APIError, type Endpoint, type PayloadRequest } from 'payload'

import { idOf } from '@pravahaone/shared'
import { requireUser } from '@pravahaone/shared/payload'

import { readDonations } from '../access/predicates'
import { receiptingEntityOf } from '../collections/donation-receipt'
import { isOrganizationsOwn } from '../lib/receipt'
import { annualGiftsOf } from '../server/annual-gifts'
import {
  readIssuerById,
  readIssuer,
  readIssuersByLocation,
  readSignature,
} from '../server/issuer'
import { acknowledgmentOf } from '../server/places'
import { renderSignatureStamp } from '../server/signature-stamp'
import {
  computeAnnualLetterVerificationCode,
  computeDonationVerificationCode,
} from '../server/verification-code'
import type { Donation } from '../types'
import type { LegalEntity } from '../types.fallback'

// server-strings: unread — the letter download reads only whether the answer is ok

/*
 * The endpoints behind the letter PDFs the donor's browser builds: they hand it the two things it cannot be trusted to invent
 * (the verification code, which proves the server issued the letter, and
 * the signature stamp, the one image that never ships as a bare file),
 * and whose letterhead each letter carries. Config-level, not on a
 * collection: an annual letter is no row anywhere, computed from
 * `donations` on the fly. No PDF is built here; the browser renders it
 * from what it already read of the API and from these answers.
 */

/**
 * What a letter is about, and the legal entity it is from: a receipt's is the entity of its donation's location; an annual
 * letter is per entity per year, and names the one it is for.
 */
type LetterIdentity =
  | { donationId: string; entity: LegalEntity | null; type: 'donation' }
  | {
      donorId: string
      entity: LegalEntity | null
      type: 'annual'
      year: number
    }

/** Returns the letter the request asks for, or throws why it may not have it. */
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
      Boolean(req.user) && String(idOf(donation.donor)) === String(req.user?.id)

    if (!isOwner && !readDonations(req)) {
      throw new APIError('Not authorized.', 403)
    }

    // A receipt, with its verification code and stamp, is for a donation
    // that completed.
    if (donation.status !== 'completed') {
      throw new APIError('This donation was not completed.', 422)
    }

    // A donation a giving platform or a donor-advised fund receipts has no
    // receipt of ours to stamp or verify.
    if (!isOrganizationsOwn(donation)) {
      throw new APIError('This donation is receipted by someone else.', 422)
    }

    return {
      donationId: String(donation.id),
      // The entity entered on the donation, else its location's.
      entity: await receiptingEntityOf(req.payload, donation, {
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
      entity = await readIssuerById(req.payload, entityParam, { depth: 1, req })
      if (!entity) {
        throw new APIError('Unknown legal entity.', 400)
      }
    } else {
      entity = await readIssuer(req.payload, null, { depth: 1, req })
    }

    // A letter exists only for a year the donor donated in: without this any
    // account could draw the signatory's stamp, and a code that verifies.
    const gifts = await annualGiftsOf(req, {
      donorId: user.id,
      entityId: entity ? String(entity.id) : null,
      entityIdOf: (await readIssuersByLocation(req.payload, req)).entityIdOf,
      year,
    })
    if (gifts.length === 0) {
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
      signatureBuffer = await readSignature(req.payload, entity)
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

    // JSON with the PNG as a data URL, never a raw binary response: a
    // binary body from a Payload endpoint reaches the browser empty on
    // this stack, and JSON is the transport every other endpoint uses.
    return Response.json(
      { dataUrl: `data:image/png;base64,${png.toString('base64')}` },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  },
  method: 'get',
  path: '/donation-letters/signature-stamp',
}

/**
 * `GET /api/donation-letters/identities`: what the account page needs to
 * print a letter under the right letterhead: every legal entity that issues
 * this site's receipts, and which entity each location's donations are
 * received by, worked out here by the one rule (`readIssuersByLocation`) and not
 * again in the browser. All of it is printed on documents handed to
 * the public; it is asked for signed in because only the account page asks.
 */
const letterIdentitiesEndpoint: Endpoint = {
  handler: async (req) => {
    requireUser(req, 'donation.refusals.signInRequired')
    const { entities, entityIdOf, locations } = await readIssuersByLocation(
      req.payload,
      req,
    )
    return Response.json(
      {
        entities: entities.map((entity) => ({
          // What its letters say of goods or services given in return, in
          // English: the letters are written in English, and a letter is
          // never in two languages.
          acknowledgment: acknowledgmentOf(entity),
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
