import {
  createPayloadRequest,
  ValidationError,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  COUNTRY_CODES,
  getSubdivisionKey,
} from '@pravahaone/payload-fields/address'
import { createRefusalError } from '@pravahaone/shared/payload'

import { orderAddressFields } from '../fields/order-address-fields'
import type {
  FulfillmentRequest,
  ShippingAddressInput,
} from '../lib/fulfillment'
import type { Fulfillment } from '../lib/pricing'
import { getStoreOptions } from '../options'
import { LOCATIONS_SLUG, ORDERS_SLUG } from '../slugs'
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
const getRegion = (
  country: null | string | undefined,
  state: null | string | undefined,
): string | undefined =>
  state ? (getSubdivisionKey(country ?? '', state) ?? state) : undefined

/**
 * Returns a given address's parts, trimmed and cut to 200 characters, with
 * its region as its code where its country lists one by that name; null when
 * it names no country the address fields know.
 */
const givenAddress = (value: unknown): null | ShippingAddressInput => {
  const given = (value ?? {}) as Record<string, unknown>
  const text = (key: keyof ShippingAddressInput) =>
    typeof given[key] === 'string' ? given[key].trim().slice(0, 200) : ''
  const country = text('country').toUpperCase()
  if (!(COUNTRY_CODES as readonly string[]).includes(country)) return null
  const region = text('region')
  return {
    country,
    dependentLocality: text('dependentLocality') || null,
    extendedAddress: text('extendedAddress') || null,
    locality: text('locality') || null,
    organization: text('organization') || null,
    postalCode: text('postalCode').toUpperCase() || null,
    recipient: text('recipient'),
    region: region ? (getSubdivisionKey(country, region) ?? region) : null,
    streetAddress: text('streetAddress'),
  }
}

/**
 * Returns one of the addresses on the customer's account (the profile
 * plugin's `addresses` array) as a parcel is sent to it: every part of the
 * entry, to the customer by the name on their account. Null when the entry
 * is not theirs or names no street or country.
 */
const savedAddress = (
  customer: null | User,
  id: string,
): null | ShippingAddressInput => {
  const row = (customer?.addresses ?? []).find((saved) => saved.id === id)
  if (!customer || !row?.streetAddress || !row.country) return null
  return {
    country: row.country,
    dependentLocality: row.dependentLocality || null,
    extendedAddress: row.extendedAddress || null,
    locality: row.locality || null,
    organization: null,
    postalCode: row.postalCode || null,
    recipient:
      [customer.givenName, customer.familyName].filter(Boolean).join(' ') ||
      customer.name ||
      '',
    region: row.region || null,
    streetAddress: row.streetAddress,
  }
}

/**
 * Refuses an address the order could not be saved with, before anything is
 * charged: the order's address fields' own checks, so a part its country's
 * rules refuse is refused with the words a saved address gets, at
 * `shippingAddress.<part>`. With `named`, an address given at checkout, a
 * parcel with no recipient is refused as a required part left empty.
 */
const assertAddressValid = async (
  req: PayloadRequest,
  address: ShippingAddressInput,
  { named }: { named: boolean },
): Promise<void> => {
  const errors: { message: string; path: string }[] = []
  if (named && !address.recipient) {
    errors.push({
      message: req.t('validation:required'),
      path: 'shippingAddress.recipient',
    })
  }
  const row = address as Record<string, unknown>
  for (const field of orderAddressFields(
    getStoreOptions(req.payload).country,
  )) {
    if (!fieldAffectsData(field) || !('validate' in field) || !field.validate) {
      continue
    }
    const path = `shippingAddress.${field.name}`
    const result = await field.validate(
      row[field.name] as never,
      {
        ...field,
        data: { shippingAddress: row },
        event: 'submit',
        operation: 'create',
        path: path.split('.'),
        req,
        siblingData: row,
      } as never,
    )
    if (result !== true) errors.push({ message: result, path })
  }
  if (errors.length > 0) {
    throw new ValidationError({ collection: ORDERS_SLUG, errors, req }, req.t)
  }
}

/**
 * Resolves the checkout's choice against the database: a pickup location
 * must be active and offer pickup, a saved address must be on the
 * customer's own account, and an address, saved or given, must keep its
 * country's rules as the order's address fields hold them (a refusal is
 * Payload's `ValidationError`, by part); a given one must name who receives
 * it. The destination (country and region) is what the tax table is matched
 * on and, for a shipment, what picks the shipping rate. `customerId` is null
 * for a guest, who has no saved addresses.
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
    if (!getStoreOptions(payload).places) {
      throw createRefusalError(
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
      throw createRefusalError(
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
        region: getRegion(at?.country, at?.region),
      },
      location,
    }
  }

  if ('address' in request) {
    const address = givenAddress(request.address)
    if (!address) {
      throw createRefusalError(
        400,
        'store.refusals.shipAddressNeeded',
        'Choose the address to ship to.',
      )
    }
    await assertAddressValid(
      req ?? (await createPayloadRequest({ payload })),
      address,
      { named: true },
    )
    return {
      address,
      fulfillment: {
        method: 'ship',
        country: address.country,
        region: getRegion(address.country, address.region),
      },
    }
  }

  if ('addressId' in request) {
    const address = customerId
      ? savedAddress(
          (await payload
            .findByID({
              collection: getStoreOptions(payload).slugMap.users as 'users',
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
      throw createRefusalError(
        400,
        'store.refusals.savedAddressNeeded',
        'Choose one of your saved addresses.',
      )
    }
    // A saved address ships to the account's name, which may be empty.
    await assertAddressValid(
      req ?? (await createPayloadRequest({ payload })),
      address,
      { named: false },
    )
    return {
      address,
      fulfillment: {
        method: 'ship',
        country: address.country,
        region: getRegion(address.country, address.region),
      },
    }
  }

  const country = request.country.toUpperCase()
  return {
    fulfillment: {
      method: 'ship',
      country,
      region: getRegion(country, request.region),
    },
  }
}
