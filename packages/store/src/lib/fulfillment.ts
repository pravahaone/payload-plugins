/** How an order reaches the customer. */
export const FULFILLMENT_METHODS = ['ship', 'pickup'] as const
export type FulfillmentMethod = (typeof FULFILLMENT_METHODS)[number]

/** The stages of an order's fulfillment. */
export const FULFILLMENT_STATUSES = [
  'pending',
  'ready',
  'shipped',
  'collected',
] as const
export type FulfillmentStatus = (typeof FULFILLMENT_STATUSES)[number]

/** Returns whether the goods have left the store: shipped, or collected. */
export const isHandedOver = (status: null | string | undefined): boolean =>
  status === 'shipped' || status === 'collected'

/**
 * An address a shipment goes to, in the order's address fields' names
 * (`addressFields()` of the fields plugin, with `recipient`): one given at
 * checkout, or one of the customer's saved addresses as the order keeps it.
 */
export type ShippingAddressInput = {
  country: string
  dependentLocality?: null | string
  extendedAddress?: null | string
  locality?: null | string
  organization?: null | string
  postalCode?: null | string
  recipient: string
  region?: null | string
  streetAddress: string
}

/**
 * How the customer asks to receive the order, as the checkout sends it and
 * the quote prices it: collected at a location that offers pickup, or
 * shipped to one of their saved addresses or, for a guest, to the address
 * given. The estimate may name the country alone, before an address is
 * chosen.
 */
export type FulfillmentRequest =
  | { method: 'pickup'; pickupLocationId?: null | string }
  | { address: ShippingAddressInput; method: 'ship' }
  | { addressId: string; method: 'ship' }
  | { country: string; method: 'ship'; region?: null | string }

/** Returns whether a request body is a fulfillment the server can resolve. */
export const isFulfillmentRequest = (
  value: unknown,
): value is FulfillmentRequest => {
  if (typeof value !== 'object' || value === null) return false
  const body = value as Record<string, unknown>
  if (body.method === 'pickup') return true
  if (body.method !== 'ship') return false
  return (
    typeof body.addressId === 'string' ||
    typeof body.country === 'string' ||
    (typeof body.address === 'object' && body.address !== null)
  )
}
