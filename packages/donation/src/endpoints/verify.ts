import {
  APIError,
  type CollectionSlug,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'
import { generatePublicId, getDefaultLocale } from '@pravahaone/shared/payload'

import { getReceiptingEntity } from '../collections/donation-receipt'
import { getNetAmount } from '../lib/standing-amount'
import { getDonationOptions } from '../options'
import { getAnnualDonations, getAnnualWindow } from '../server/annual-donations'
import { getIssuersByLocation } from '../server/issuer'
import {
  parseVerificationCode,
  verifyAnnualLetterCode,
  verifyDonationCode,
} from '../server/verification-code'
import type { Donation, User } from '../types'
import type { LegalEntity } from '../types.fallback'

// server-strings: unread — the verify page words every answer itself, and reads a refusal as not valid

/** Returns whether the app's accounts have the `publicId` field. */
const keepsPublicIds = (payload: Payload, users: CollectionSlug): boolean =>
  Boolean(
    payload.collections[users]?.config.flattenedFields.some(
      ({ name }) => name === 'publicId',
    ),
  )

/**
 * Returns, for an app whose accounts keep no public id, the donors of the
 * year's donations whose id gives the `publicId` the code spells.
 */
const getDonorsOfYear = async (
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
    docs.flatMap(({ donor }) => (donor ? [String(getId(donor))] : [])),
  )
  return [...donors].filter((id) => generatePublicId(id) === publicId)
}

/**
 * The public `GET /api/donation-letters/verify?code=…` endpoint, which says
 * whether a code printed on a receipt or an annual letter was issued here
 * and, if so, answers the current record. A receipt whose donation was since
 * refunded or disputed answers `withdrawn`: genuine, but no longer standing.
 *
 * Anyone who scans a code reaches it, so it cannot list donors by guessing:
 * every record matching the code's `publicId` is checked against its tag, and
 * the answer holds only what the letter already shows (the name, the amounts,
 * the date or the year).
 */
export const donationVerifyEndpoint: Endpoint = {
  handler: async (req) => {
    const code = req.searchParams.get('code')
    if (!code) {
      throw new APIError('Missing code.', 400)
    }

    const parsed = parseVerificationCode(code)
    if (!parsed) {
      throw new APIError('Not a recognized verification code.', 404)
    }

    // The name a letter is verified under is its legal entity's; an app with
    // no legal entity on file falls back to the name its email is sent under.
    const { site } = await buildSiteEmailContext(
      req.payload,
      getDefaultLocale(req.payload),
    )
    const getEntityName = (entity: LegalEntity | null): string =>
      entity?.legalName || site.name

    if (parsed.type === 'donation') {
      // `publicId` is not unique: read every match and keep the one whose
      // real id gives the code's tag.
      const candidates = await req.payload.find({
        collection: 'donations',
        depth: 1,
        limit: 5,
        pagination: false,
        overrideAccess: true,
        req,
        where: { publicId: { equals: parsed.publicId } },
      })

      // Read as the plugin's type: an app with no generated types gets the
      // fallback type rather than Payload's untyped document.
      const donation = (candidates.docs as Donation[]).find((candidate) =>
        verifyDonationCode(req.payload, parsed.tag, String(candidate.id)),
      )

      if (!donation) {
        throw new APIError('That donation no longer exists.', 404)
      }

      // A receipt for a donation that was refunded or is under dispute was
      // issued here and no longer stands: the answer says so, and whose it
      // was, with nothing of the donation.
      if (donation.status === 'refunded' || donation.status === 'disputed') {
        return Response.json({
          legalName: getEntityName(
            await getReceiptingEntity(req.payload, donation, { req }),
          ),
          type: 'donation',
          valid: false,
          withdrawn: true,
        })
      }

      // A donation that never completed has no receipt.
      if (donation.status !== 'completed') {
        throw new APIError('That donation was not completed.', 404)
      }

      return Response.json({
        amount: formatAmount(
          getNetAmount(donation),
          donation.currency,
          getFormattingLocale(
            req.i18n?.language ?? getDefaultLocale(req.payload),
            getSiteCountry(req.payload),
          ),
        ),
        date: donation.donatedAt,
        donorName: donation.name || 'a donor',
        // The time zone its day is read in; `null` reads in the reader's.
        timezone: donation.timezone ?? null,
        legalName: getEntityName(
          await getReceiptingEntity(req.payload, donation, { req }),
        ),
        type: 'donation',
        valid: true,
      })
    }

    const { end, start } = getAnnualWindow(parsed.year)

    const users = getDonationOptions(req.payload).slugMap.users
    const donorCandidates = await req.payload.find({
      collection: users,
      depth: 0,
      limit: 5,
      pagination: false,
      overrideAccess: true,
      req,
      where: keepsPublicIds(req.payload, users)
        ? { publicId: { equals: parsed.publicId } }
        : {
            id: { in: await getDonorsOfYear(req, parsed.publicId, start, end) },
          },
    })

    // The tag proves (donor, year, legal entity); the code spells only the
    // first two, so each of the few entities is tried, and none for an app
    // that has no legal entity on file.
    const issuers = await getIssuersByLocation(req.payload, req)
    const entities: (LegalEntity | null)[] = [...issuers.entities, null]
    let donor: undefined | User
    let entity: LegalEntity | null = null
    for (const candidate of donorCandidates.docs as User[]) {
      const matched = entities.find((each) =>
        verifyAnnualLetterCode(
          req.payload,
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
      throw new APIError('That donor no longer exists.', 404)
    }

    // Counted again here, never trusted from the code: it proves the
    // donor, the year and the entity, not an amount.
    const received = await getAnnualDonations(req, {
      donorId: donor.id,
      entityId: entity ? String(entity.id) : null,
      entityIdOf: issuers.entityIdOf,
      year: parsed.year,
    })

    const totalsByCurrency = new Map<string, number>()
    for (const donation of received) {
      totalsByCurrency.set(
        donation.currency,
        (totalsByCurrency.get(donation.currency) ?? 0) + getNetAmount(donation),
      )
    }

    return Response.json({
      donorName: donor.name || 'a donor',
      donationCount: received.length,
      legalName: getEntityName(entity),
      totals: [...totalsByCurrency.entries()].map(([currency, amount]) => ({
        amount: formatAmount(
          amount,
          currency,
          getFormattingLocale(
            req.i18n?.language ?? getDefaultLocale(req.payload),
            getSiteCountry(req.payload),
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
