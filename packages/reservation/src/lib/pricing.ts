import {
  getChargeStep,
  getStripeMinimum,
} from '@pravahaone/payload-payment/lib'
import { getDayInZone } from '@pravahaone/shared/zones'

export const PRICING_MODES = [
  { label: 'Free', value: 'free' },
  { label: 'Fixed amount', value: 'fixed' },
  {
    label: 'Sliding scale: the guest chooses between a minimum and a maximum',
    value: 'sliding',
  },
  {
    label:
      'Suggested amount: the guest chooses, zero allowed unless a minimum is set',
    value: 'suggested',
  },
] as const

export type PricingMode = (typeof PRICING_MODES)[number]['value']

const PRICING_UNITS = [
  { label: 'Per person', value: 'per-person' },
  { label: 'Per party', value: 'per-party' },
  { label: 'Per person per night', value: 'per-person-per-night' },
  { label: 'Per party per night', value: 'per-party-per-night' },
  { label: 'Per person per session', value: 'per-person-per-session' },
  { label: 'Per party per session', value: 'per-party-per-session' },
] as const

export type PricingUnit = (typeof PRICING_UNITS)[number]['value']

/**
 * The units an event's price may use: a registration has no nights, and one for
 * some of an event's sessions pays for the sessions it holds.
 */
export const EVENT_PRICING_UNITS = PRICING_UNITS.filter(
  (unit) => !unit.value.endsWith('-per-night'),
)

/** The units a stay's price may use: a stay has nights and no sessions. */
export const STAY_PRICING_UNITS = PRICING_UNITS.filter(
  (unit) => !unit.value.endsWith('-per-session'),
)

export const SETTLEMENTS = [
  {
    label: 'Now: paid on a Stripe-hosted page when booking',
    value: 'now',
  },
  { label: 'On arrival: settled by staff at the desk', value: 'on-arrival' },
] as const

export type Settlement = (typeof SETTLEMENTS)[number]['value']

/**
 * A price as a collection stores it, for events and stays alike: a mode, the
 * unit the amount is multiplied by, and how it is paid; `inherit` defers to
 * another price. Amounts are integers in the currency's smallest unit, as
 * Stripe takes them.
 */
export type Pricing = {
  amount?: null | number
  currency?: null | string
  /** Whether the booking may add a donation to the price, paid with it. */
  invitesDonation?: boolean | null
  maximum?: null | number
  minimum?: null | number
  mode?: 'inherit' | null | PricingMode
  paymentReminderDays?: null | number
  requiresStaffConfirmation?: boolean | null
  settlement?: null | Settlement
  unit?: null | PricingUnit
}

/**
 * Returns whether a booking under this price waits for staff to vouch for it,
 * or for its payment, before it holds a place: the price asks for that, the
 * booking is paid on arrival, and something is still owed.
 */
export const isAwaitingVouch = (
  pricing: null | Pick<Pricing, 'requiresStaffConfirmation'> | undefined,
  payment:
    | null
    | {
        amountAgreed?: null | number
        amountPaid?: null | number
        settlement?: null | string
      }
    | undefined,
): boolean =>
  Boolean(pricing?.requiresStaffConfirmation) &&
  payment?.settlement === 'on-arrival' &&
  (payment.amountAgreed ?? 0) > (payment.amountPaid ?? 0)

/** Returns how many times the unit amount applies. */
export const getUnitMultiplier = (
  unit: null | PricingUnit | undefined,
  {
    guestCount,
    nights,
    sessions = 1,
  }: { guestCount: number; nights: number; sessions?: number },
): number => {
  switch (unit) {
    case 'per-person':
      return Math.max(1, guestCount)
    case 'per-person-per-night':
      return Math.max(1, guestCount) * Math.max(1, nights)
    case 'per-party-per-night':
      return Math.max(1, nights)
    case 'per-person-per-session':
      return Math.max(1, guestCount) * Math.max(1, sessions)
    case 'per-party-per-session':
      return Math.max(1, sessions)
    default:
      return 1
  }
}

/**
 * Returns the fair value of a stay, for the receipt of a donation paid with it:
 * the stay type's value of a night, counted as its price is (per person when
 * the price is, else per party), over the stay's nights. `null` where the stay
 * type gives no value.
 */
export const getStayValue = (
  nightValue: null | number | undefined,
  unit: null | PricingUnit | undefined,
  { guestCount, nights }: { guestCount: number; nights: number },
): null | number => {
  if (typeof nightValue !== 'number' || nightValue <= 0) return null
  const perPerson = unit === 'per-person' || unit === 'per-person-per-night'
  return (
    nightValue * Math.max(1, nights) * (perPerson ? Math.max(1, guestCount) : 1)
  )
}

/** Why a price cannot be quoted. */
export type PricingProblem =
  | 'aboveMaximum'
  | 'amountNeeded'
  | 'belowMinimum'
  | 'notSet'
  | 'wholeUnits'

/**
 * The error for a price that cannot be quoted. `quoteBooking` runs in the
 * browser and on the server, so the error names its `problem` and the caller
 * words it: the price picker by `reservation.money.problems`, with `amount`
 * (the bound, in the currency's smallest unit) formatted for the visitor; the
 * server by `createPricingRefusal`. The message is for the log.
 */
export class PricingError extends Error {
  constructor(
    readonly problem: PricingProblem,
    sentence: string,
    readonly amount?: number,
  ) {
    super(sentence)
  }
}

/**
 * Returns the amount a booking agrees to: the price's unit amount, or the
 * guest's choice within a sliding scale or above a suggested amount's minimum,
 * times the unit multiplier (the people, the nights of a stay, the sessions a
 * registration holds). Throws `PricingError` when the choice is outside what
 * the mode allows or a needed amount is missing.
 */
export const quoteBooking = (
  pricing: null | Pricing | undefined,
  {
    chosen,
    guestCount,
    nights = 1,
    sessions = 1,
  }: {
    chosen?: null | number
    guestCount: number
    nights?: number
    sessions?: number
  },
): number => {
  const mode = pricing?.mode ?? 'free'
  if (mode === 'free') return 0
  if (mode === 'inherit') {
    throw new PricingError(
      'notSet',
      'This price inherits another and must be resolved first.',
    )
  }

  const multiplier = getUnitMultiplier(pricing?.unit, {
    guestCount,
    nights,
    sessions,
  })
  const isAmount = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0

  if (mode === 'fixed') {
    if (!isAmount(pricing?.amount)) {
      throw new PricingError('notSet', 'This price has no amount configured.')
    }
    return pricing.amount * multiplier
  }

  if (!isAmount(chosen)) {
    throw new PricingError('amountNeeded', 'Choose an amount.')
  }
  // Stripe charges ISK and UGX in whole units only.
  if (pricing?.currency && chosen % getChargeStep(pricing.currency) !== 0) {
    throw new PricingError(
      'wholeUnits',
      'Choose an amount in whole units of the currency.',
    )
  }
  if (mode === 'sliding') {
    const minimum = pricing?.minimum ?? 0
    const maximum = pricing?.maximum
    if (chosen < minimum) {
      throw new PricingError(
        'belowMinimum',
        `The amount must be at least ${minimum}.`,
        minimum,
      )
    }
    if (isAmount(maximum) && chosen > maximum) {
      throw new PricingError(
        'aboveMaximum',
        `The amount must be at most ${maximum}.`,
        maximum,
      )
    }
    return payable(pricing, chosen, multiplier)
  }

  // The `suggested` mode.
  const minimum = pricing?.minimum ?? 0
  if (chosen < minimum) {
    throw new PricingError(
      'belowMinimum',
      `The amount must be at least ${minimum}.`,
      minimum,
    )
  }
  return payable(pricing, chosen, multiplier)
}

/**
 * Returns a chosen amount times its multiplier; throws where it is paid now and
 * falls between zero and Stripe's minimum charge, which the checkout could not
 * take. The bound is per unit, as the amount is chosen.
 */
const payable = (
  pricing: null | Pricing | undefined,
  chosen: number,
  multiplier: number,
): number => {
  const total = chosen * multiplier
  const least =
    pricing?.settlement === 'now' && pricing.currency
      ? getStripeMinimum(pricing.currency)
      : 0
  if (total > 0 && total < least) {
    const bound = Math.ceil(least / multiplier)
    throw new PricingError(
      'belowMinimum',
      `The amount must be at least ${bound}.`,
      bound,
    )
  }
  return total
}

/** The most one Stripe payment may be, in the smallest unit of a dollar. */
const MOST_ONE_PAYMENT = 99_999_999

/**
 * Returns the donation a booking carries on top of its price: a whole amount in
 * the smallest currency unit Stripe charges (`getChargeStep`), where the price
 * invites one, `donationsWithBookings` is set, and the booking costs something
 * and is paid now, since the donation is charged on the booking's own Stripe
 * checkout. Anything else returns 0. Never part of the amount agreed.
 */
export const getAcceptedDonationAmount = (
  raw: unknown,
  {
    amountAgreed,
    donationsWithBookings,
    pricing,
  }: {
    amountAgreed: number
    donationsWithBookings: boolean
    pricing: null | Pricing | undefined
  },
): number => {
  if (
    !donationsWithBookings ||
    !pricing?.invitesDonation ||
    pricing.settlement !== 'now'
  )
    return 0
  if (amountAgreed <= 0) return 0
  return typeof raw === 'number' &&
    Number.isInteger(raw) &&
    raw > 0 &&
    raw % getChargeStep(pricing.currency ?? '') === 0 &&
    raw + amountAgreed <= MOST_ONE_PAYMENT
    ? raw
    : 0
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** Returns a calendar day as it stands, an instant as its day in a zone. */
const toCalendarDay = (value: string, timeZone?: null | string): string =>
  DAY.test(value) ? value : getDayInZone(value, timeZone)

/**
 * Returns the nights between check-in and check-out, at least one: the
 * calendar days between them on the place's clock. Each is a day
 * (`YYYY-MM-DD`) or an instant, read in `timeZone`, in UTC without one;
 * 22:00 Monday to 08:00 Wednesday is two nights, whatever the hours.
 */
export const countNights = (
  checkIn: string,
  checkOut: string,
  timeZone?: null | string,
): number =>
  Math.max(
    1,
    Math.round(
      (Date.parse(`${toCalendarDay(checkOut, timeZone)}T00:00:00Z`) -
        Date.parse(`${toCalendarDay(checkIn, timeZone)}T00:00:00Z`)) /
        (24 * 60 * 60 * 1000),
    ),
  )
