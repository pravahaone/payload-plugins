// server-strings: staff — the payments inbox is worked from the admin panel, by those who may work it
import { APIError } from 'payload'

import type {
  AllocationCandidate,
  AllocationTarget,
  ReportHooks,
} from '@pravahaone/payload-payment'
import { attachWindow, formatAmount } from '@pravahaone/payload-payment/lib'
import { formattingLocale, siteCountryOf } from '@pravahaone/shared'
import { dayInZone, instantInZone } from '@pravahaone/shared/zones'

import { manageDonations } from '../access/predicates'
import {
  donationLocationOrMain,
  zoneOfPlace,
} from '../collections/donation-location'
import { isDonationCurrency } from '../lib/currency'
import { giftZoneOf } from '../lib/gift-zone'
import { DONATION_DONATIONS_TARGET } from '../lib/inbox'
import { donationOptions } from '../options'
import { DONATIONS_SLUG, LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import type { Location } from '../types.fallback'
import { recordCounterGift } from './counter-gift'
import { sendReceiptNow } from './receipt-now'

/** A donation's day where it was made, as the receipt and the letter read it. */
const givenOn = ({
  donatedAt,
  timeZone,
}: Pick<Donation, 'donatedAt' | 'timeZone'>): string =>
  dayInZone(donatedAt, giftZoneOf({ timeZone }, 'UTC'))

/**
 * A gift a member reports sending by Zelle or check: no record yet, for
 * whatever amount they say, for the location they chose (by slug, as the
 * donate page names it; an inactive or unknown one is the main location's).
 * The donation is made only when its money is: the bank's row allocated,
 * or a person recording it as received.
 */
const giftReports: ReportHooks = {
  open: async ({ details, doc, payload, req }) => {
    if (doc) return null
    const slug = (details as null | { location?: unknown } | undefined)
      ?.location
    const location =
      typeof slug === 'string' && slug && donationOptions(payload).places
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
      currency: donationOptions(payload).currency,
      details: { location: location?.id ?? null },
      label: location ? `A gift to ${location.name}` : 'A gift',
      owing: null,
    }
  },
  purpose: 'donations',
}

/**
 * A donation as something an incoming payment can be. A
 * donation needs its donor, so nothing is offered for a payer nobody knows. For
 * a known member the inbox offers the donation a person already typed in for
 * the same method and amount within a few days (attaching creates
 * nothing), and otherwise a new row: one per donation, entered
 * by the person who confirmed it, its receipt unsent.
 * A payment in a currency donations do not take is offered as none.
 */
export const donationsTarget: AllocationTarget = {
  key: DONATION_DONATIONS_TARGET,
  label: 'Donations',
  // Who may type a donation in may confirm one.
  allowed: manageDonations,
  reports: giftReports,

  suggest: async ({ isAllocated, member, payload, payment, req }) => {
    const currency = payment.currency.toLowerCase()
    if (!member || !isDonationCurrency(currency)) return []
    const { from, until } = attachWindow(payment.receivedAt)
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
          // Typed in by a person: stamped by an account. The stamp is
          // polymorphic, so it is asked which collection it names.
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
        label: `Donation of ${formatAmount(donation.amount, donation.currency, formattingLocale('en', siteCountryOf(payload)))} entered for ${givenOn({ donatedAt: donation.donatedAt, timeZone: donation.timeZone })}`,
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
    // A gift its donor reported is for the location they chose; nothing
    // else about an incoming payment says, so the main one, corrected on
    // the donation by whoever keeps the ledger.
    const location = report?.details?.location as
      | Location['id']
      | null
      | undefined
    // A check is given when it is mailed, so its date is the gift's.
    const writtenOn = report?.check?.writtenOn
    const written = await recordCounterGift({
      amount: part.amount,
      currency: payment.currency,
      donor: part.member,
      key: payment.sourceKey,
      location: location ?? null,
      method: payment.method,
      // Noon on the day written, where the gift was given: noon UTC is
      // already the next day east of UTC+12, and the next tax year on
      // 31 December.
      receivedAt: writtenOn
        ? instantInZone(
            writtenOn.slice(0, 10),
            '12:00',
            await zoneOfPlace(
              req,
              location ?? (await donationLocationOrMain(req, null)),
            ),
          ).toISOString()
        : // A bank export's posting day comes at noon UTC; the ledger
          // moves it to noon where the gift was given (`dayWhereGiven`).
          payment.receivedAt,
      reference: payment.reference,
      req,
    })
    // The donor asked for this gift to be recorded and the money is shown:
    // its receipt goes now, as a card gift's does.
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

  // A gift is never taken back by a void: a person decides, told whether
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
