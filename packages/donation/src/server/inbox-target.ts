// server-strings: staff — the payments inbox is worked from the admin panel, by those who may work it
import { APIError } from 'payload'

import type {
  AllocationCandidate,
  AllocationTarget,
  ReportHooks,
} from '@pravahaone/payload-payment'
import { getAttachWindow, formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'
import { getDayInZone, getInstantInZone } from '@pravahaone/shared/zones'

import { canManageDonations } from '../access/predicates'
import {
  resolveDonationLocation,
  zoneOfPlace,
} from '../collections/donation-location'
import { isCurrencyCode } from '../lib/currency'
import { getDonationTimezone } from '../lib/donation-zone'
import { DONATION_DONATIONS_TARGET } from '../lib/inbox-target-name'
import { getDonationOptions } from '../options'
import { DONATIONS_SLUG, LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import type { Location } from '../types.fallback'
import { recordCounterDonation } from './counter-donation'
import { sendReceiptNow } from './send-receipt-now'

/** Returns a donation's day where it was made, as its receipt reads it. */
const givenOn = ({
  donatedAt,
  timezone,
}: Pick<Donation, 'donatedAt' | 'timezone'>): string =>
  getDayInZone(donatedAt, getDonationTimezone({ timezone }, 'UTC'))

/**
 * The report hooks for a donation a member says they sent by Zelle or check,
 * for any amount and for the location they chose by slug (an inactive or
 * unknown slug gives the main location). No donation is recorded until its
 * money is: the bank's payment allocated, or staff recording it as received.
 */
const donationReports: ReportHooks = {
  open: async ({ details, doc, payload, req }) => {
    if (doc) return null
    const slug = (details as null | { location?: unknown } | undefined)
      ?.location
    const location =
      typeof slug === 'string' && slug && getDonationOptions(payload).places
        ? ((await payload.findOne({
            collection: LOCATIONS_SLUG,
            depth: 0,
            overrideAccess: true,
            req,
            where: {
              and: [{ slug: { equals: slug } }, { active: { equals: true } }],
            },
          })) as Location | null)
        : undefined
    return {
      currency: getDonationOptions(payload).currency,
      details: { location: location?.id ?? null },
      label: location ? `A donation to ${location.name}` : 'A donation',
      owing: null,
    }
  },
  purpose: 'donations',
}

/**
 * The payments inbox target for a donation. A donation needs its donor, so a
 * payer nobody knows is offered nothing. For a known member the inbox offers a
 * donation staff entered with the same method and amount within a few days,
 * and otherwise a new donation, entered by the person who confirms it. A
 * payment whose code is not a currency is offered nothing.
 */
export const donationsTarget: AllocationTarget = {
  key: DONATION_DONATIONS_TARGET,
  label: 'Donations',
  // Who may type a donation in may confirm one.
  allowed: canManageDonations,
  reports: donationReports,

  suggest: async ({ isAllocated, member, payload, payment, req }) => {
    const currency = payment.currency.toLowerCase()
    if (!member || !isCurrencyCode(currency)) return []
    const { from, until } = getAttachWindow(payment.receivedAt)
    // Every match in the window: those already matched to a payment are
    // dropped after the read, so a cap could hide one that is not.
    const typed = await payload.find({
      collection: DONATIONS_SLUG,
      depth: 0,
      limit: 0,
      pagination: false,
      overrideAccess: true,
      req,
      sort: '-donatedAt',
      where: {
        and: [
          { donor: { equals: member } },
          { method: { equals: payment.method } },
          { amount: { equals: payment.amount } },
          { currency: { equals: currency } },
          { status: { equals: 'completed' } },
          // Entered by a person: `createdBy` names an account. The field is
          // polymorphic, so the query names the collection.
          { 'createdBy.relationTo': { equals: payload.config.admin.user } },
          { donatedAt: { greater_than_equal: from } },
          { donatedAt: { less_than_equal: until } },
        ],
      },
    })
    const candidates: AllocationCandidate[] = []
    for (const donation of typed.docs) {
      if (await isAllocated(DONATIONS_SLUG, donation.id)) continue
      candidates.push({
        amount: payment.amount,
        doc: String(donation.id),
        kind: 'attach',
        label: `Donation of ${formatAmount(donation.amount, donation.currency, getFormattingLocale('en', getSiteCountry(payload)))} entered for ${givenOn({ donatedAt: donation.donatedAt, timezone: donation.timezone })}`,
        member,
        target: DONATION_DONATIONS_TARGET,
        why: 'member',
      })
    }
    candidates.push({
      amount: payment.amount,
      kind: 'create',
      label: 'A new donation',
      member,
      target: DONATION_DONATIONS_TARGET,
      why: 'member',
    })
    return candidates
  },

  allocate: async ({ part, payload, payment, report, req }) => {
    if (part.kind === 'attach') {
      if (!part.doc) throw new APIError('Which donation is it?', 400)
      const donation = await payload.findByID({
        collection: DONATIONS_SLUG,
        id: part.doc,
        depth: 0,
        overrideAccess: true,
        req,
      })
      if (donation.amount !== part.amount) {
        throw new APIError(
          'The donation typed in is for another amount; correct it first, or record a new donation.',
          400,
        )
      }
      if (donation.currency !== payment.currency.toLowerCase()) {
        throw new APIError(
          'The donation typed in is in another currency; correct it first, or record a new donation.',
          400,
        )
      }
      if (!donation.externalReference && payment.reference) {
        await payload.update({
          collection: DONATIONS_SLUG,
          id: donation.id,
          data: { externalReference: payment.reference },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }
      return { collection: DONATIONS_SLUG, doc: String(donation.id) }
    }
    if (part.kind !== 'create') {
      throw new APIError(
        'A donation is recorded or attached, never settled.',
        400,
      )
    }
    if (!part.member) throw new APIError('A donation needs its donor.', 400)
    // A reported donation is for the location its donor chose; otherwise
    // nothing says, so it takes the main one and staff correct it.
    const location = report?.details?.location as
      | Location['id']
      | null
      | undefined
    // A donation by check is made when the check is mailed, so its date is
    // the donation's.
    const writtenOn = report?.check?.writtenOn
    const written = await recordCounterDonation({
      amount: part.amount,
      currency: payment.currency,
      donor: part.member,
      key: payment.sourceKey,
      location: location ?? null,
      method: payment.method,
      // Noon on the day written, in the location's time zone, as
      // `normalizeDonationDate` stores a day.
      receivedAt: writtenOn
        ? getInstantInZone(
            writtenOn.slice(0, 10),
            '12:00',
            await zoneOfPlace(
              req,
              location ?? (await resolveDonationLocation(req, null)),
            ),
          ).toISOString()
        : // A bank export's posting day comes at noon UTC, which
          // `normalizeDonationDate` moves to noon where it was made.
          payment.receivedAt,
      reference: payment.reference,
      req,
    })
    // The donor asked for this donation to be recorded and the money is shown:
    // its receipt goes now, as a card donation's does.
    if (report) {
      const donation = (await payload.findByID({
        collection: DONATIONS_SLUG,
        depth: 1,
        id: written.doc,
        overrideAccess: true,
        req,
      })) as Donation
      await sendReceiptNow({ donation, req, source: 'payments inbox' })
    }
    return written
  },

  // A donation is never taken back by a void: a person decides, told whether
  // its receipt is already out.
  standing: async ({ part, payload, req }) => {
    const donation = (await payload.findByID({
      collection: DONATIONS_SLUG,
      depth: 0,
      disableErrors: true,
      id: part.doc,
      overrideAccess: true,
      req,
    })) as Donation | null
    if (!donation?.receiptSent) return null
    return `its receipt (${donation.publicId ?? String(donation.id)}, ${givenOn(donation)}) already sent to the donor`
  },
}
