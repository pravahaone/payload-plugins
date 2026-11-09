import type { CollectionBeforeValidateHook, EmailField, Field } from 'payload'
import { email, fieldAffectsData } from 'payload/shared'

import { idOf } from '@pravahaone/shared'

import { storeOptions } from '../options'
import { tr } from '../translations/labels'
import type { Order } from '../types'

/**
 * The panel asks for the address only with no account chosen: on the save,
 * `buyerFromCustomer` has filled it from the account first.
 */
const unlessLinked: EmailField['validate'] = (value, options) =>
  email(value, {
    ...options,
    required:
      options.event === 'submit' ||
      !(options.siblingData as { customer?: unknown })?.customer,
  })

/**
 * Who an order is for, on its own row: the plugin's
 * `customerEmail`, where the order's mail goes, with the name it greets, the
 * language it was placed in and the zone of the browser it was placed from
 * beside it. `customer` is the account it is
 * linked to where there is one. Required on the order, where an account
 * chosen supplies it (`buyerFromCustomer`); the plugin's own on the
 * transaction.
 */
export const withBuyer = (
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
export const buyerFromCustomer: CollectionBeforeValidateHook<Order> = async ({
  data,
  originalDoc,
  req,
}) => {
  const id = data?.customer ? idOf(data.customer) : null
  if (!id) return data
  const relinked =
    Boolean(originalDoc) && String(idOf(originalDoc?.customer)) !== String(id)
  const kept = (field: 'customerEmail' | 'customerName') =>
    Boolean(data?.[field]) &&
    !(relinked && data?.[field] === originalDoc?.[field])
  if (kept('customerEmail') && kept('customerName')) return data
  const account = (await req.payload.findByID({
    collection: storeOptions(req.payload).slugs.users,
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
