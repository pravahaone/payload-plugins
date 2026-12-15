import type { CollectionBeforeValidateHook, EmailField, Field } from 'payload'
import { email, fieldAffectsData } from 'payload/shared'

import { getId } from '@pravahaone/shared'

import { getStoreOptions } from '../options'
import { tr } from '../translations/labels'
import type { Order } from '../types'

/**
 * Validates the order's email address. The admin form asks for it only while
 * no account is chosen; on the save it is always required, since
 * `setBuyerFromCustomer` has filled it from the account first.
 */
const unlessLinked: EmailField['validate'] = (value, options) =>
  email(value, {
    ...options,
    required:
      options.event === 'submit' ||
      !(options.siblingData as { customer?: unknown })?.customer,
  })

/**
 * Returns `fields` with the buyer's fields beside the ecommerce plugin's
 * `customerEmail`, where the order's email goes: the name it greets, the
 * language the order was placed in and the time zone of the browser it was
 * placed from. `customer` is the linked account where there is one. The
 * email is required on the order, where a chosen account supplies it
 * (`setBuyerFromCustomer`), and left as the ecommerce plugin has it on the
 * transaction.
 */
export const addBuyerFields = (
  fields: Field[],
  { required }: { required: boolean },
): Field[] =>
  fields.flatMap((field): Field[] =>
    fieldAffectsData(field) &&
    field.name === 'customerEmail' &&
    field.type === 'email'
      ? [
          {
            ...field,
            admin: {
              ...field.admin,
              description: tr('store:orders.customerEmailDescription'),
            },
            ...(required ? { required, validate: unlessLinked } : {}),
          },
          {
            name: 'customerName',
            type: 'text',
            admin: {
              description: tr('store:orders.customerNameDescription'),
              position: 'sidebar',
            },
          },
          {
            name: 'preferredLocale',
            type: 'text',
            admin: {
              description: tr('store:orders.preferredLocaleDescription'),
              position: 'sidebar',
              readOnly: true,
            },
          },
          {
            name: 'deviceTimezone',
            type: 'text',
            maxLength: 64,
            admin: {
              description: tr('store:orders.deviceTimezoneDescription'),
              position: 'sidebar',
              readOnly: true,
            },
          },
        ]
      : [field],
  )

/**
 * Fills an order's email address and name from its account where the order
 * has none, or where the account is newly chosen and this save gives no
 * others: staff choosing a customer in the admin panel, or correcting whose
 * an order is.
 */
export const setBuyerFromCustomer: CollectionBeforeValidateHook<
  Order
> = async ({ data, originalDoc, req }) => {
  const id = data?.customer ? getId(data.customer) : null
  if (!id) return data
  const relinked =
    Boolean(originalDoc) && String(getId(originalDoc?.customer)) !== String(id)
  const kept = (field: 'customerEmail' | 'customerName') =>
    Boolean(data?.[field]) &&
    !(relinked && data?.[field] === originalDoc?.[field])
  if (kept('customerEmail') && kept('customerName')) return data
  const account = (await req.payload.findByID({
    collection: getStoreOptions(req.payload).slugMap.users,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { email: true, name: true },
  })) as null | { email?: null | string; name?: null | string }
  return {
    ...data,
    customerEmail: kept('customerEmail')
      ? data?.customerEmail
      : account?.email || data?.customerEmail,
    customerName: kept('customerName')
      ? data?.customerName
      : account?.name || data?.customerName,
  }
}
