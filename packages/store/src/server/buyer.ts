import type { Payload, PayloadRequest } from 'payload'

import { getId, getReaderTimezone } from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { buildGuestOrderPath } from '../lib/routes'
import { getStoreOptions } from '../options'
import type { Order } from '../types'
import { computeOrderLinkKey } from './order-link'

/** The recipient of an order's customer emails. */
export type Buyer = {
  email: string
  locale?: null | string
  name: string
  /**
   * A guest's order page, opened by its key; an account's orders are on the
   * account.
   */
  orderUrl?: string
  timezone: string
}

/**
 * Returns the recipient of an order's emails, or null when the order has no
 * address to write to. The email goes to the linked account's current
 * address where there is one, else the order's, greeting the name there. The
 * language and time zone are the account's where set, else those the order
 * was placed with, else the app's; a guest's email links their order's page
 * by its key. The account is read with `overrideAccess`, since a webhook or a
 * job has no user.
 */
export const resolveBuyer = async (
  payload: Payload,
  order: Pick<
    Order,
    | 'customer'
    | 'customerEmail'
    | 'customerName'
    | 'deviceTimezone'
    | 'id'
    | 'preferredLocale'
  >,
  req?: PayloadRequest,
): Promise<Buyer | null> => {
  const id = order.customer ? getId(order.customer) : null
  const account = id
    ? ((await payload.findByID({
        collection: getStoreOptions(payload).slugMap.users,
        depth: 0,
        disableErrors: true,
        id,
        overrideAccess: true,
        req,
        select: {
          deviceTimezone: true,
          email: true,
          name: true,
          preferredLocale: true,
          timezone: true,
        },
      })) as null | {
        deviceTimezone?: null | string
        email?: null | string
        name?: null | string
        preferredLocale?: null | string
        timezone?: null | string
      })
    : null
  const email = account?.email || order.customerEmail
  if (!email) return null
  const locale = account?.preferredLocale || order.preferredLocale
  const pageLocale = isSiteLocale(payload, locale)
    ? locale
    : getDefaultLocale(payload)
  return {
    email,
    locale,
    name: account?.name || order.customerName || email,
    ...(id
      ? {}
      : {
          orderUrl: `${payload.config.serverURL}${buildGuestOrderPath(pageLocale, order.id, computeOrderLinkKey(payload.secret, order.id))}`,
        }),
    timezone: getReaderTimezone(payload, {
      deviceTimezone: account?.deviceTimezone || order.deviceTimezone,
      timezone: account?.timezone,
    }),
  }
}
