import type { CollectionConfig, PayloadRequest } from 'payload'

import { PAYMENT_METHOD_OPTIONS } from '../lib/payment-methods'
import type { ResolvedPaymentOptions } from '../options'
import { PAYER_PAIRINGS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import { canReconcilePayments } from './access'

/**
 * The `payer-pairings` collection, which remembers payers for the payments
 * inbox: that this Zelle name or this PayPal payer is this member, confirmed
 * once by a person so the next payment matches itself; or that the payer is
 * an intermediary (a donor-advised fund sponsor, a giving platform, an
 * employer's matching program), which pays on behalf of many people and so
 * is never paired with one: its payments always wait for a person.
 */
export const createPayerPairingsCollection = ({
  slugMap: slugs,
}: ResolvedPaymentOptions): CollectionConfig => ({
  slug: PAYER_PAIRINGS_SLUG,
  access: {
    create: canReconcilePayments,
    delete: canReconcilePayments,
    read: canReconcilePayments,
    update: canReconcilePayments,
  },
  admin: {
    defaultColumns: ['label', 'method', 'member', 'intermediary'],
    description: tr('payment:payerPairings.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'label',
  },
  labels: {
    plural: tr('payment:payerPairings.plural'),
    singular: tr('payment:payerPairings.singular'),
  },
  fields: [
    {
      name: 'identity',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: tr('payment:payerPairings.identityDescription'),
      },
    },
    {
      name: 'label',
      type: 'text',
      required: true,
      admin: { description: tr('payment:payerPairings.labelDescription') },
    },
    { name: 'method', type: 'select', options: PAYMENT_METHOD_OPTIONS },
    {
      name: 'member',
      type: 'relationship',
      relationTo: slugs.users,
      index: true,
      // What the app holds about the member, so their data export has it.
      custom: { includeWholeInExport: true },
      validate: (
        value: unknown,
        { req, siblingData }: { req: PayloadRequest; siblingData: unknown },
      ) => {
        const intermediary = Boolean(
          (siblingData as { intermediary?: boolean } | undefined)?.intermediary,
        )
        if (intermediary && value) {
          return req.t('payment:payerPairings.intermediaryUnpaired' as never)
        }
        if (!intermediary && !value) {
          return req.t('payment:payerPairings.memberOrIntermediary' as never)
        }
        return true
      },
    },
    {
      name: 'intermediary',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('payment:payerPairings.intermediaryDescription'),
      },
    },
    { name: 'note', type: 'text', maxLength: 240 },
    {
      name: 'confirmedBy',
      type: 'relationship',
      relationTo: slugs.users,
      // Written by the inbox alone, with access overridden, when a person
      // confirms a payment's member: never a request's to name.
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
      // Who confirmed the pairing, not who it is about.
      custom: { excludeFromRecordsRegistry: true },
    },
  ],
  timestamps: true,
  versions: false,
})
