import type { Option } from 'payload'

import {
  EVENT_PRICING_UNITS,
  PRICING_MODES,
  SETTLEMENTS,
  STAY_PRICING_UNITS,
  type PricingMode,
  type PricingUnit,
  type Settlement,
} from '../lib/pricing'
import {
  REGISTRATION_STATUSES,
  type RegistrationStatus,
} from '../lib/registration-status'
import { STAY_PURPOSES, type StayPurpose } from '../lib/stay-purposes'
import { tr } from '../translations/labels'

// The admin panel's select options over the value lists in `lib/`, labelled
// by the translation keys below, so a select and a page agree on each value.

const MODE_KEYS = {
  fixed: 'reservation:pricing.modes.fixed',
  free: 'reservation:pricing.modes.free',
  sliding: 'reservation:pricing.modes.sliding',
  suggested: 'reservation:pricing.modes.suggested',
} as const satisfies Record<PricingMode, string>

const UNIT_KEYS = {
  'per-party': 'reservation:pricing.units.perParty',
  'per-party-per-night': 'reservation:pricing.units.perPartyPerNight',
  'per-person': 'reservation:pricing.units.perPerson',
  'per-party-per-session': 'reservation:pricing.units.perPartyPerSession',
  'per-person-per-night': 'reservation:pricing.units.perPersonPerNight',
  'per-person-per-session': 'reservation:pricing.units.perPersonPerSession',
} as const satisfies Record<PricingUnit, string>

const SETTLEMENT_KEYS = {
  now: 'reservation:pricing.settlements.now',
  'on-arrival': 'reservation:pricing.settlements.onArrival',
} as const satisfies Record<Settlement, string>

const PURPOSE_KEYS = {
  'event-attendance': 'reservation:purposes.eventAttendance',
  'family-visit': 'reservation:purposes.familyVisit',
  other: 'reservation:purposes.other',
  'personal-retreat': 'reservation:purposes.personalRetreat',
  'volunteer-work': 'reservation:purposes.volunteerWork',
} as const satisfies Record<StayPurpose, string>

const STATUS_KEYS = {
  attended: 'reservation:statuses.attended',
  cancelled: 'reservation:statuses.cancelled',
  confirmed: 'reservation:statuses.confirmed',
  pending: 'reservation:statuses.pending',
  waitlisted: 'reservation:statuses.waitlisted',
} as const satisfies Record<RegistrationStatus, string>

/**
 * Returns how a price may be set: free, fixed, a sliding scale or a suggested
 * amount.
 */
export const getPricingModeOptions = (): Option[] =>
  PRICING_MODES.map(({ value }) => ({ label: tr(MODE_KEYS[value]), value }))

/**
 * Returns what a price may be multiplied by: a stay's by nights, an event's by
 * sessions.
 */
export const getPricingUnitOptions = (nights: boolean): Option[] =>
  (nights ? STAY_PRICING_UNITS : EVENT_PRICING_UNITS).map(({ value }) => ({
    label: tr(UNIT_KEYS[value]),
    value,
  }))

/** Returns when the money may be paid. */
export const getSettlementOptions = (): Option[] =>
  SETTLEMENTS.map(({ value }) => ({ label: tr(SETTLEMENT_KEYS[value]), value }))

/** Returns the reasons a guest may be staying. */
export const getStayPurposeOptions = (): Option[] =>
  STAY_PURPOSES.map(({ value }) => ({ label: tr(PURPOSE_KEYS[value]), value }))

/** Returns the statuses of a registration. */
export const getRegistrationStatusOptions = (): Option[] =>
  REGISTRATION_STATUSES.map((value) => ({
    label: tr(STATUS_KEYS[value]),
    value,
  }))
