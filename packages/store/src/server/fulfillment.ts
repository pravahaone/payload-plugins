import type { Payload, PayloadRequest } from 'payload'

import {
  addressRules,
  subdivisionKey,
} from '@pravahaone/payload-fields/address'
import { refuse } from '@pravahaone/shared/payload'

import type {
  FulfillmentRequest,
  ShippingAddressInput,
} from '../lib/fulfillment'
import type { Fulfillment } from '../lib/pricing'
import { storeOptions } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import type { StoreLocation, User } from '../types'

export {
  isFulfillmentRequest,
  type FulfillmentRequest,
} from '../lib/fulfillment'

/**
 * A resolved fulfillment: what pricing needs, and the address or location
 * the order records.
 */
export type ResolvedFulfillment = {
  address?: ShippingAddressInput
  fulfillment: Fulfillment
  location?: StoreLocation
}

/**
 * Returns a state or province as the tax table names it: its code where the
 * country lists them and the text names one, else the text.
 */
const regionOf = (
  country: null | string | undefined,
  state: null | string | undefined,
): string | undefined =>
  state ? (subdivisionKey(country ?? '', state) ?? state) : undefined

/**
 * A given address's parts, trimmed and bounded, its state as its code, or
 * null where it lacks what a parcel needs or names a state its country
 * does not list.
 */
const givenAddress = (value: unknown): null | ShippingAddressInput => {
  const given = (value ?? {}) as Record<string, unknown>
  const text = (key: keyof ShippingAddressInput) =>
    typeof given[key] === 'string' ? given[key].trim().slice(0, 200) : ''
  const address: ShippingAddressInput = {
    addressLine1: text('addressLine1'),
    addressLine2: text('addressLine2') || null,
    city: text('city'),
    company: text('company') || null,
    country: text('country').toUpperCase(),
    firstName: text('firstName'),
    lastName: text('lastName') || null,
    phone: text('phone') || null,
    postalCode: text('postalCode') || null,
    state: text('state') || null,
    title: text('title') || null,
  }
  if (
    !address.firstName ||
    !address.addressLine1 ||
    !address.city ||
    !/^[A-Z]{2}$/.test(address.country)
  ) {
    return null
  }
  // A country that asks for a state is taxed by it: none is no address.
  if (!address.state) {
    return addressRules(address.country).required.includes('state')
      ? null
      : address
  }
  const state = subdivisionKey(address.country, address.state)
  if (state) return { ...address, state }
  return addressRules(address.country).subdivisions.length > 0 ? null : address
}

/**
 * One of the addresses on the customer's profile (the profile plugin's
 * `addresses` rows), as a parcel is sent to it: to the customer, by the
 * name on their account. Null where the row is not theirs or lacks what a
 * parcel needs.
 */
const savedAddress = (
  customer: null | User,
  id: string,
): null | ShippingAddressInput => {
  const row = (customer?.addresses ?? []).find((saved) => saved.id === id)
  if (!customer || !row?.streetAddress || !row.city || !row.country) {
    return null
  }
  return {
    addressLine1: row.streetAddress,
    // An order's address has no line of its own for a neighborhood or
    // district; it goes on the second line, below the street.
    addressLine2:
      [row.extendedAddress, row.dependentLocality].filter(Boolean).join(', ') ||
      null,
    city: row.city,
    company: null,
    country: row.country,
    firstName: customer.givenName || customer.name || '',
    lastName: customer.givenName ? customer.familyName || null : null,
    phone: null,
    postalCode: row.postalCode || null,
    state: row.state || null,
    title: null,
  }
}

/**
 * Resolves the checkout's choice against the database: a pickup location
 * must be active and offer pickup, a saved address must be on the
 * customer's own profile, and an address given rather than saved must
 * name who receives it,
 * a street, a city and a country. The destination (country and region)
 * is what the tax table is matched on and, for a shipment, what picks the
 * shipping rate. `customerId` is null for a guest, who has no saved
 * addresses.
 */
export const resolveFulfillment = async ({
  customerId,
  payload,
  req,
  request,
}: {
  customerId: null | string
  payload: Payload
  req?: PayloadRequest
  request: FulfillmentRequest
}): Promise<ResolvedFulfillment> => {
  if (request.method === 'pickup') {
    // An app without locations has nowhere to collect at.
    if (!storeOptions(payload).places) {
      throw refuse(
        400,
        'store.refusals.noPickupThere',
        'That location does not offer pickup.',
      )
    }
    if (!request.pickupLocationId) return { fulfillment: { method: 'pickup' } }
    const location = (await payload
      .findByID({
        collection: LOCATIONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: request.pickupLocationId,
        req,
        overrideAccess: true,
      })
      .catch(() => null)) as StoreLocation | null
    if (!location || !location.active || !location.offersPickup) {
      throw refuse(
        400,
        'store.refusals.noPickupThere',
        'That location does not offer pickup.',
      )
    }
    const at = location.address
    return {
      fulfillment: {
        method: 'pickup',
        country: at?.country ?? undefined,
        region: regionOf(at?.country, at?.state),
      },
      location,
    }
  }

  if ('address' in request) {
    const address = givenAddress(request.address)
    if (!address) {
      throw refuse(
        400,
        'store.refusals.shipAddressNeeded',
        'Choose the address to ship to.',
      )
    }
    return {
      address,
      fulfillment: {
        method: 'ship',
        country: address.country,
        region: regionOf(address.country, address.state),
      },
    }
  }

  if ('addressId' in request) {
    const address = customerId
      ? savedAddress(
          (await payload
            .findByID({
              collection: storeOptions(payload).slugs.users as 'users',
              depth: 0,
              disableErrors: true,
              id: customerId,
              req,
              overrideAccess: true,
            })
            .catch(() => null)) as null | User,
          request.addressId,
        )
      : null
    if (!address) {
      throw refuse(
        400,
        'store.refusals.savedAddressNeeded',
        'Choose one of your saved addresses.',
      )
    }
    return {
      address,
      fulfillment: {
        method: 'ship',
        country: address.country,
        region: regionOf(address.country, address.state),
      },
    }
  }

  const country = request.country.toUpperCase()
  return {
    fulfillment: {
      method: 'ship',
      country,
      region: regionOf(country, request.region),
    },
  }
}
