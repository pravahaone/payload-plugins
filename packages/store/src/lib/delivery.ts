import type { Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { idOf } from '@pravahaone/shared'

import { storeEmailMessages, type StoreEmailMessages } from '../email/messages'
import { LOCATIONS_SLUG } from '../slugs'
import type { Order } from '../types'

/**
 * Returns the name of the location an order is collected at, or null for a
 * shipped order or a location since removed. Read with access overridden:
 * the mails that name it run for the customer and for staff alike.
 */
export const pickupLocationName = async (
  payload: Payload,
  order: Pick<Order, 'fulfillmentMethod' | 'pickupLocation'>,
  req?: PayloadRequest,
): Promise<null | string> => {
  if (order.fulfillmentMethod !== 'pickup') return null
  if (order.pickupLocation && typeof order.pickupLocation === 'object') {
    return order.pickupLocation.name ?? null
  }
  const id = idOf(order.pickupLocation)
  if (!id) return null
  const location = await payload
    .findByID({
      collection: LOCATIONS_SLUG,
      depth: 0,
      disableErrors: true,
      id,
      overrideAccess: true,
      req,
    })
    .catch(() => null)
  return location?.name ?? null
}

/**
 * Returns "Collect at North Branch" or "Ship to Springfield, US" for an
 * order, in `locale` (English unless given), with the street when `street`
 * is set. A part that is missing is replaced by a general phrase, so the
 * sentence always ends in a place. `words` are the mail's strings for the
 * locale, with the app's own over them.
 */
export const deliveryPhrase = (
  order: Pick<Order, 'fulfillmentMethod' | 'shippingAddress'>,
  locationName: null | string,
  {
    locale = 'en',
    street = false,
    words = storeEmailMessages(locale).delivery,
  }: {
    locale?: string
    street?: boolean
    words?: StoreEmailMessages['delivery']
  } = {},
): string => {
  if (order.fulfillmentMethod === 'pickup') {
    return locationName
      ? formatMessage(locale, words.collectAt, { location: locationName })
      : words.collectAtChosen
  }
  const to = order.shippingAddress
  const place = [street ? to?.addressLine1 : null, to?.city, to?.country]
    .filter(Boolean)
    .join(', ')
  return place
    ? formatMessage(locale, words.shipTo, { place })
    : words.shipToOrder
}
