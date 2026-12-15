import type {
  CollectionSlug,
  Description,
  Field,
  FieldAccess,
  FieldHook,
  TextFieldSingleValidation,
} from 'payload'

import {
  PAYMENT_ENTRY_SOURCES,
  PAYMENT_METHOD_OPTIONS,
  paymentReferenceRequired,
  type PaymentEntry,
} from '../lib/payment-methods'
import { tr } from '../translations/labels'
import { wholeAmount } from './money'

/**
 * A row a person adds carries who added it and when: the entry is stamped
 * with the signed-in user unless it already names one, and a row with no
 * source is a person's. Only the server names one: a request's own
 * `enteredBy` and `source` are dropped by field access before this runs.
 * Rows the processor or the inbox write say so themselves and carry no user.
 */
const stampEntries: FieldHook = ({ req, value }) => {
  if (!Array.isArray(value)) return value
  const now = new Date().toISOString()
  return (value as Partial<PaymentEntry>[]).map((entry) => {
    const source = entry.source ?? 'staff'
    return {
      ...entry,
      enteredBy:
        entry.enteredBy ?? (source === 'staff' ? (req.user?.id ?? null) : null),
      receivedAt: entry.receivedAt ?? now,
      source,
    }
  })
}

/**
 * Written by the server alone: the processor, the inbox and the desk write
 * with access overridden, and a request keeps the stored value.
 */
const serverOnly = { create: () => false, update: () => false }

/** A check's number is the one reference an entry must carry. */
const checkNeedsItsNumber: TextFieldSingleValidation = (
  value,
  { req, siblingData },
) =>
  paymentReferenceRequired((siblingData as Partial<PaymentEntry>)?.method) &&
  !(typeof value === 'string' && value.trim())
    ? req.t('payment:entries.checkNeedsNumber' as never)
    : true

/**
 * The `entries` array field of payments toward something owed: one row per
 * payment, by the plugin's one payment-method list, so that a transfer sent
 * ahead and a check at the door are two entries on one booking and a payment
 * read from a statement has an entry to attach to. The plugin that owns the
 * collection passes who may write it and derives what the entries add up to.
 */
export const paymentEntriesField = ({
  description,
  internalRead,
  update,
  users,
}: {
  description?: Description
  /**
   * Who reads an entry's note and who recorded it; the owner of the record
   * reads the rest.
   */
  internalRead: FieldAccess
  /** Who may add or change entries through the collection's own API. */
  update: FieldAccess
  /**
   * The slug of the app's users collection, by which a row records who
   * entered it.
   */
  users: CollectionSlug
}): Field => ({
  name: 'entries',
  type: 'array',
  access: { create: update, update },
  admin: {
    description: description ?? tr('payment:entries.description'),
    initCollapsed: true,
  },
  hooks: { beforeChange: [stampEntries] },
  labels: {
    plural: tr('payment:entries.payments'),
    singular: tr('payment:entries.payment'),
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'amount',
          type: 'number',
          validate: wholeAmount,
          required: true,
          min: 1,
          admin: {
            description: tr('payment:entries.amountDescription'),
            step: 1,
          },
        },
        {
          name: 'method',
          type: 'select',
          required: true,
          options: PAYMENT_METHOD_OPTIONS,
        },
        {
          name: 'receivedAt',
          type: 'date',
          admin: {
            date: { pickerAppearance: 'dayAndTime' },
            description: tr('payment:entries.receivedAtDescription'),
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'reference',
          type: 'text',
          maxLength: 120,
          admin: {
            description: tr('payment:entries.referenceDescription'),
          },
          validate: checkNeedsItsNumber,
        },
        {
          name: 'note',
          type: 'text',
          maxLength: 240,
          access: { read: internalRead },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          type: 'select',
          access: serverOnly,
          defaultValue: 'staff',
          options: PAYMENT_ENTRY_SOURCES.map((value) => ({
            label: tr(`payment:entries.sources.${value}`),
            value,
          })),
          admin: { readOnly: true },
        },
        {
          name: 'processorMethod',
          type: 'text',
          access: serverOnly,
          maxLength: 40,
          admin: {
            description: tr('payment:entries.processorMethodDescription'),
            readOnly: true,
          },
        },
        {
          name: 'enteredBy',
          type: 'relationship',
          relationTo: users,
          access: { ...serverOnly, read: internalRead },
          admin: { readOnly: true },
          // Who recorded the money, not who the record is about.
          custom: { excludeFromRecordsRegistry: true },
        },
      ],
    },
  ],
})
