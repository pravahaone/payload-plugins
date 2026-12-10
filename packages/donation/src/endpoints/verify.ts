import type { CollectionSlug, Endpoint, Payload, PayloadRequest } from 'payload'

import { siteEmailContext } from '@pravahaone/payload-messaging/server'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { formattingLocale, idOf, siteCountryOf } from '@pravahaone/shared'
import { derivePublicId, defaultLocaleOf } from '@pravahaone/shared/payload'

import { receiptingEntityOf } from '../collections/donation-receipt'
import { standingAmountOf } from '../lib/standing-amount'
import { donationOptions } from '../options'
import { annualGiftsOf, annualWindowOf } from '../server/annual-gifts'
import { readIssuersByLocation } from '../server/issuer'
import {
  parseVerificationCode,
  verifyAnnualLetterCode,
  verifyDonationCode,
} from '../server/verification-code'
import type { Donation, User } from '../types'
import type { LegalEntity } from '../types.fallback'

// server-strings: unread — the verify page words every answer itself and reads only `valid` and `withdrawn`

/** Whether the site's accounts keep the `publicId` an annual code spells. */
const keepsPublicIds = (payload: Payload, users: CollectionSlug): boolean =>
  Boolean(
    payload.collections[users]?.config.flattenedFields.some(
      ({ name }) => name === 'publicId',
    ),
  )

/**
 * Where the site's accounts keep no public id: the donors of the year's
 * gifts whose id derives the one the code spells.
 */
const yearsDonorsOf = async (
  req: PayloadRequest,
  publicId: string,
  start: string,
  end: string,
): Promise<string[]> => {
  const { docs } = await req.payload.find({
    collection: 'donations',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { donor: true },
    where: {
      and: [
        { donor: { exists: true } },
        { donatedAt: { greater_than_equal: start } },
        { donatedAt: { less_than: end } },
      ],
    },
  })
  const donors = new Set(
    docs.flatMap(({ donor }) => (donor ? [String(idOf(donor))] : [])),
  )
  return [...donors].filter((id) => derivePublicId(id) === publicId)
}

/**
 * `GET /api/donation-letters/verify?code=…`, public: whether a code
 * printed on a receipt or an annual letter was issued by this server, and
 * when it was, the current record: a difference from what an
 * old letter printed is for a person to notice, not a cryptographic
 * failure. A receipt whose gift was since refunded or disputed answers
 * `withdrawn`: genuine, and standing for nothing, which the page tells
 * apart from a code nobody issued. Anyone who scans a code reaches this,
 * so it never becomes a way to browse donors by guessing: the code's
 * structure is parsed, every record matching its `publicId` is checked
 * against the tag, and the answer holds only what the letter itself
 * already shows: the name, the amounts, the date or the year.
 */
export const donationVerifyEndpoint: Endpoint = {
  handler: async (req) => {
    const code = req.searchParams.get('code')
    if (!code) {
      return Response.json(
        { error: 'Missing code.', valid: false },
        { status: 400 },
      )
    }

    const parsed = parseVerificationCode(code)
    if (!parsed) {
      return Response.json(
        { error: 'Not a recognized verification code.', valid: false },
        { status: 404 },
      )
    }

    // The name a letter is verified under is its legal entity's;
    // a site with no entity on file falls back to the name its mail is sent
    // under, which the site gives the messaging plugin.
    const { site } = await siteEmailContext(
      req.payload,
      defaultLocaleOf(req.payload),
    )
    const nameOf = (entity: LegalEntity | null): string =>
      entity?.legalName || site.name

    if (parsed.type === 'donation') {
      // publicId is not guaranteed unique (see `derivePublicId`'s own
      // entropy warning): look up every candidate, then accept only the
      // one whose REAL id's recomputed tag actually matches the code.
      const candidates = await req.payload.find({
        collection: 'donations',
        depth: 1,
        limit: 5,
        pagination: false,
        overrideAccess: true,
        req,
        where: { publicId: { equals: parsed.publicId } },
      })

      // Read as the module's type: a site with no generated types gets the
      // fallback rather than Payload's untyped document.
      const donation = (candidates.docs as Donation[]).find((candidate) =>
        verifyDonationCode(
          req.payload.secret,
          parsed.tag,
          String(candidate.id),
        ),
      )

      if (!donation) {
        return Response.json(
          { error: 'That donation no longer exists.', valid: false },
          { status: 404 },
        )
      }

      // A receipt for a gift that was refunded or is under dispute was
      // issued here and no longer stands: the answer says so, and whose it
      // was, with nothing of the gift.
      if (donation.status === 'refunded' || donation.status === 'disputed') {
        return Response.json({
          legalName: nameOf(
            await receiptingEntityOf(req.payload, donation, { req }),
          ),
          type: 'donation',
          valid: false,
          withdrawn: true,
        })
      }

      // A gift that never completed has no receipt.
      if (donation.status !== 'completed') {
        return Response.json(
          { error: 'That donation was not completed.', valid: false },
          { status: 404 },
        )
      }

      return Response.json({
        amount: formatAmount(
          standingAmountOf(donation),
          donation.currency,
          formattingLocale(
            req.i18n?.language ?? defaultLocaleOf(req.payload),
            siteCountryOf(req.payload),
          ),
        ),
        date: donation.donatedAt,
        donorName: donation.name || 'a donor',
        // Where it was made, which its day is read in; none, the reader's.
        timeZone: donation.timeZone ?? null,
        legalName: nameOf(
          await receiptingEntityOf(req.payload, donation, { req }),
        ),
        type: 'donation',
        valid: true,
      })
    }

    const { end, start } = annualWindowOf(parsed.year)

    const users = donationOptions(req.payload).slugs.users
    const donorCandidates = await req.payload.find({
      collection: users,
      depth: 0,
      limit: 5,
      pagination: false,
      overrideAccess: true,
      req,
      where: keepsPublicIds(req.payload, users)
        ? { publicId: { equals: parsed.publicId } }
        : { id: { in: await yearsDonorsOf(req, parsed.publicId, start, end) } },
    })

    // The tag proves (donor, year, legal entity); the code spells only the
    // first two, so each of the few entities is tried, and "none" for a site
    // that has no entity on file.
    const issuers = await readIssuersByLocation(req.payload, req)
    const entities: (LegalEntity | null)[] = [...issuers.entities, null]
    let donor: undefined | User
    let entity: LegalEntity | null = null
    for (const candidate of donorCandidates.docs as User[]) {
      const matched = entities.find((each) =>
        verifyAnnualLetterCode(
          req.payload.secret,
          parsed.tag,
          String(candidate.id),
          parsed.year,
          each ? String(each.id) : null,
        ),
      )
      if (matched !== undefined) {
        donor = candidate
        entity = matched
        break
      }
    }

    if (!donor) {
      return Response.json(
        { error: 'That donor no longer exists.', valid: false },
        { status: 404 },
      )
    }

    // Counted again here, never trusted from the code: it proves the
    // donor, the year and the entity, not an amount.
    const received = await annualGiftsOf(req, {
      donorId: donor.id,
      entityId: entity ? String(entity.id) : null,
      entityIdOf: issuers.entityIdOf,
      year: parsed.year,
    })

    const totalsByCurrency = new Map<string, number>()
    for (const donation of received) {
      totalsByCurrency.set(
        donation.currency,
        (totalsByCurrency.get(donation.currency) ?? 0) +
          standingAmountOf(donation),
      )
    }

    return Response.json({
      donorName: donor.name || 'a donor',
      donationCount: received.length,
      legalName: nameOf(entity),
      totals: [...totalsByCurrency.entries()].map(([currency, amount]) => ({
        amount: formatAmount(
          amount,
          currency,
          formattingLocale(
            req.i18n?.language ?? defaultLocaleOf(req.payload),
            siteCountryOf(req.payload),
          ),
        ),
        currency,
      })),
      type: 'annual',
      valid: true,
      year: parsed.year,
    })
  },
  method: 'get',
  path: '/donation-letters/verify',
}
