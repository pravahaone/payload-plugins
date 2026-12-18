import type { Endpoint } from 'payload'

import { isPaymentMethod } from '@pravahaone/payload-payment/lib'
import { getId } from '@pravahaone/shared'
import {
  readJsonBody,
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { canStayWithoutCharge } from '../access/predicates'
import {
  getAcceptedDonationAmount,
  countNights,
  PricingError,
  quoteBooking,
  type Pricing,
} from '../lib/pricing'
import { isStayPurpose, type StayPurpose } from '../lib/stay-purposes'
import {
  getCurrency,
  LONGEST_STAY_NIGHTS,
  getReservationOptions,
} from '../options'
import { createPricingRefusal } from '../server/create-pricing-refusal'
import { getStayHouses } from '../server/houses'
import { assertNamesOnFile } from '../server/names'
import { getGender, validateParty } from '../server/party'
import { sendStayRequestedEmails } from '../server/stay-notifications'
import { placeStay } from '../server/stay-placement'
import { getEventTimezone } from '../server/time-zone'
import { resolveVisitorGuest } from '../server/visitor'
import { freezeWaiver, resolveStayWaiver } from '../server/waiver'
import { RESERVATIONS_SLUG } from '../slugs'
import type { User } from '../types'

/**
 * The `POST /api/reservations/request` endpoint, where a member requests a stay
 * at a location over a date range, optionally saying how they will pay one paid
 * on arrival (`declaredMethod`). Answers 201 with the stay as the member may
 * read it.
 *
 * The request becomes a pending stay in the location's first room free for
 * those dates (`placeStay`); the coordinator may change the room when
 * confirming (`assertCanConfirmStay`). The waiver the stay asks for
 * (`resolveStayWaiver`) is frozen onto it for the guest's acceptance. The guest
 * and the approvers are emailed once the stay exists. A visitor with no account
 * requests as the guest they name, after the captcha (`resolveVisitorGuest`),
 * only a stay that is free or paid on arrival.
 */
export const requestReservationEndpoint: Endpoint = {
  method: 'post',
  path: '/request',
  handler: async (req) => {
    const user = req.user as null | User
    if (user) assertNamesOnFile(req)

    const body = await readJsonBody<{
      chosenAmount?: unknown
      declaredMethod?: unknown
      endTime?: string
      gender?: unknown
      donation?: unknown
      guest?: unknown
      locale?: unknown
      locationId?: number | string
      party?: { ageGroup?: string; gender?: string; name?: string }[]
      purpose?: string
      purposeOther?: string
      reference?: string
      startTime?: string
      travelNotes?: string
      waiverAccepted?: boolean
    }>(req)

    const {
      chosenAmount,
      locationId,
      startTime,
      endTime,
      party,
      purpose,
      purposeOther,
      reference,
      travelNotes,
      waiverAccepted,
    } = body ?? {}
    const guest = user
      ? null
      : await resolveVisitorGuest(
          req,
          body?.guest,
          isSiteLocale(req.payload, body?.locale)
            ? body.locale
            : getDefaultLocale(req.payload),
        )

    if (!locationId || !startTime || !endTime) {
      throw createRefusalError(
        400,
        'reservation.refusals.stayDetailsNeeded',
        'A location, check-in date, and check-out date are all required.',
      )
    }

    if (new Date(startTime).getTime() < Date.now()) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkInPast',
        'Check-in cannot be in the past.',
      )
    }
    if (new Date(endTime).getTime() <= new Date(startTime).getTime()) {
      throw createRefusalError(
        400,
        'reservation.refusals.checkOutBeforeCheckIn',
        'Check-out must be after check-in.',
      )
    }
    // Nights are counted on the house's clock.
    const zone = await getEventTimezone(
      req.payload,
      { location: locationId },
      req,
    )
    if (countNights(startTime, endTime, zone) > LONGEST_STAY_NIGHTS) {
      throw createRefusalError(
        400,
        'reservation.refusals.stayTooLong',
        `A stay can be booked for up to ${LONGEST_STAY_NIGHTS} nights.`,
        { nights: LONGEST_STAY_NIGHTS },
      )
    }

    if (purpose !== undefined && !isStayPurpose(purpose)) {
      throw createRefusalError(
        400,
        'reservation.refusals.purposeNeeded',
        'Choose a valid purpose of visit.',
      )
    }
    const validatedPurpose: StayPurpose | undefined = isStayPurpose(purpose)
      ? purpose
      : undefined

    // A stay always names each person in its party.
    const validatedParty = validateParty(req.payload, party, {
      links: Boolean(user),
      names: true,
    }).map(({ account, ageGroup, gender, name }) => ({
      account,
      ageGroup,
      gender,
      name,
    }))

    // With several stay types, the stay takes the first until its coordinator
    // chooses when confirming (`requoteStay`), and a price the guest would
    // choose is quoted at its minimum, so the stay is never stored as free.
    const [house] = await getStayHouses(req.payload, { locationId, req })
    if (!house) {
      throw createRefusalError(
        400,
        'reservation.refusals.notSetUp',
        'This house takes no stays yet.',
      )
    }
    const service = house.stayTypes[0]!
    const settled = house.stayTypes.length === 1
    // A guest who stays without charge is quoted nothing, whatever the
    // stay type asks, for the whole party.
    const freeStay = canStayWithoutCharge(req)
    const pricing = freeStay
      ? null
      : (service.pricing as null | Pricing | undefined)
    let amountAgreed: number
    try {
      amountAgreed = quoteBooking(pricing, {
        chosen: settled
          ? typeof chosenAmount === 'number'
            ? chosenAmount
            : null
          : (pricing?.minimum ?? 0),
        guestCount: validatedParty.length + 1,
        nights: countNights(startTime, endTime, zone),
      })
    } catch (error) {
      if (error instanceof PricingError) throw createPricingRefusal(error)
      throw error
    }
    if (
      guest &&
      pricing &&
      pricing.mode !== 'free' &&
      (pricing.settlement ?? 'on-arrival') === 'now'
    ) {
      throw createRefusalError(
        400,
        'reservation.refusals.signInToPayOnline',
        'A stay paid online is booked from an account. Sign in to request it.',
      )
    }
    const asked = await resolveStayWaiver(req, {
      location: locationId,
      stayType: service,
    })
    const waiverDocument = getId(asked?.document)
    if (asked && waiverDocument === undefined) {
      throw createRefusalError(
        400,
        'reservation.refusals.notSetUp',
        'This stay asks a waiver and none is named; one must be set before stays can be requested.',
      )
    }
    const waiverSnapshot =
      waiverDocument === undefined
        ? null
        : await freezeWaiver(req, waiverDocument)
    const settlement = pricing?.settlement ?? 'on-arrival'
    const reservation = await placeStay({
      data: {
        ...(user ? { customer: user.id } : { guest }),
        gender: getGender(req.payload, body?.gender) ?? null,
        party: validatedParty,
        payment: {
          amountAgreed,
          currency: getCurrency(pricing, req.payload),
          declaredMethod:
            amountAgreed > 0 &&
            settlement === 'on-arrival' &&
            isPaymentMethod(body?.declaredMethod)
              ? body.declaredMethod
              : null,
          donation: getAcceptedDonationAmount(body?.donation, {
            amountAgreed,
            donationsWithBookings: getReservationOptions(req.payload)
              .donationsWithBookings,
            pricing,
          }),
          settlement: amountAgreed > 0 ? settlement : null,
        },
        ...(freeStay ? { freeStay: true } : {}),
        purpose: validatedPurpose,
        purposeOther: validatedPurpose === 'other' ? purposeOther : undefined,
        reference:
          typeof reference === 'string' && reference.trim()
            ? reference.trim()
            : undefined,
        travelNotes,
        waiverAccepted: Boolean(waiverAccepted),
      },
      endTime,
      locationId,
      req,
      startTime,
      stayTypeId: service.id,
      waiverSnapshotId: waiverSnapshot?.id ?? null,
    })

    await sendStayRequestedEmails({
      guest: user ?? guest!,
      locationId,
      payload: req.payload,
      reservation,
    })

    return Response.json(
      (await req.payload.findByID({
        collection: RESERVATIONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: reservation.id,
        overrideAccess: false,
        req,
      })) ?? {
        id: reservation.id,
        status: reservation.status,
      },
      { status: 201 },
    )
  },
}
