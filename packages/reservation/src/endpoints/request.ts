import type { Endpoint } from 'payload'

import { isPaymentMethod } from '@pravahaone/payload-payment/lib'
import { idOf } from '@pravahaone/shared'
import {
  readJsonBody,
  refuse,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { stayWithoutCharge } from '../access/predicates'
import {
  acceptedGift,
  nightsBetween,
  PricingError,
  quote,
  type Pricing,
} from '../lib/pricing'
import { isStayPurpose, type StayPurpose } from '../lib/purposes'
import { currencyOf, LONGEST_STAY_NIGHTS, reservationOptions } from '../options'
import { housesTakingStays } from '../server/houses'
import { requireNamesOnFile } from '../server/names'
import { genderOf, validateParty } from '../server/party'
import { pricingRefusal } from '../server/pricing-refusal'
import { notifyStayRequested } from '../server/stay-notifications'
import { placeStay } from '../server/stay-placement'
import { visitingGuest } from '../server/visitor'
import { freezeWaiver, stayAskedWaiver } from '../server/waiver'
import { RESERVATIONS_SLUG } from '../slugs'
import type { User } from '../types'

/**
 * `POST /api/reservations/request`: a member asks for a stay at
 * a location over a date range, optionally saying how they mean to pay one
 * settled on arrival (`declaredMethod`). The request becomes a pending reservation
 * on the first room of the location free for those dates (`placeStay`);
 * the coordinator reallocates the room when confirming. Nothing is decided
 * about who may confirm here: that is `enforceApproval` on the collection.
 * The waiver the stay asks (`stayAskedWaiver`) is frozen onto it, for the
 * guest's acceptance to refer to; one that asks none freezes none.
 * The guest is acknowledged and the approvers notified after the row
 * exists. A visitor with no account asks as the guest they name, past the
 * challenge (`visitingGuest`), for a stay settled on arrival or free: one
 * paid online is paid from an account page a visitor does not have.
 * Answers 201 with the stay as the member may read it.
 */
export const requestReservationEndpoint: Endpoint = {
  method: 'post',
  path: '/request',
  handler: async (req) => {
    const user = req.user as null | User
    if (user) requireNamesOnFile(req)

    const body = await readJsonBody<{
      chosenAmount?: unknown
      declaredMethod?: unknown
      endTime?: string
      gender?: unknown
      gift?: unknown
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
      : await visitingGuest(
          req,
          body?.guest,
          isSiteLocale(req.payload, body?.locale)
            ? body.locale
            : defaultLocaleOf(req.payload),
        )

    if (!locationId || !startTime || !endTime) {
      throw refuse(
        400,
        'reservation.refusals.stayDetailsNeeded',
        'A location, check-in date, and check-out date are all required.',
      )
    }

    if (new Date(startTime).getTime() < Date.now()) {
      throw refuse(
        400,
        'reservation.refusals.checkInPast',
        'Check-in cannot be in the past.',
      )
    }
    if (new Date(endTime).getTime() <= new Date(startTime).getTime()) {
      throw refuse(
        400,
        'reservation.refusals.checkOutBeforeCheckIn',
        'Check-out must be after check-in.',
      )
    }
    if (nightsBetween(startTime, endTime) > LONGEST_STAY_NIGHTS) {
      throw refuse(
        400,
        'reservation.refusals.stayTooLong',
        `A stay can be booked for up to ${LONGEST_STAY_NIGHTS} nights.`,
        { nights: LONGEST_STAY_NIGHTS },
      )
    }

    if (purpose !== undefined && !isStayPurpose(purpose)) {
      throw refuse(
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
    const [house] = await housesTakingStays(req.payload, { locationId, req })
    if (!house) {
      throw refuse(
        400,
        'reservation.refusals.notSetUp',
        'This house takes no stays yet.',
      )
    }
    const service = house.stayTypes[0]!
    const settled = house.stayTypes.length === 1
    // A guest who stays without charge is quoted nothing, whatever the
    // stay type asks, for the whole party.
    const freeStay = stayWithoutCharge(req)
    const pricing = freeStay
      ? null
      : (service.pricing as null | Pricing | undefined)
    let amountAgreed: number
    try {
      amountAgreed = quote(pricing, {
        chosen: settled
          ? typeof chosenAmount === 'number'
            ? chosenAmount
            : null
          : (pricing?.minimum ?? 0),
        guestCount: validatedParty.length + 1,
        nights: nightsBetween(startTime, endTime),
      })
    } catch (error) {
      if (error instanceof PricingError) throw pricingRefusal(error)
      throw error
    }
    if (
      guest &&
      pricing &&
      pricing.mode !== 'free' &&
      (pricing.settlement ?? 'on-arrival') === 'now'
    ) {
      throw refuse(
        400,
        'reservation.refusals.signInToPayOnline',
        'A stay paid online is booked from an account. Sign in to request it.',
      )
    }
    const asked = await stayAskedWaiver(req, {
      location: locationId,
      stayType: service,
    })
    const waiverDocument = idOf(asked?.document)
    if (asked && waiverDocument === undefined) {
      throw refuse(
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
        gender: genderOf(req.payload, body?.gender) ?? null,
        party: validatedParty,
        payment: {
          amountAgreed,
          currency: currencyOf(pricing, req.payload),
          declaredMethod:
            amountAgreed > 0 &&
            settlement === 'on-arrival' &&
            isPaymentMethod(body?.declaredMethod)
              ? body.declaredMethod
              : null,
          gift: acceptedGift(body?.gift, {
            amountAgreed,
            gifts: reservationOptions(req.payload).gifts,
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

    await notifyStayRequested({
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
