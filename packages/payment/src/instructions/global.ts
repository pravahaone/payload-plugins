import {
  createUpdatedByField,
  type Field,
  type GlobalConfig,
  type TextFieldSingleValidation,
} from 'payload'

import { can, hasAnyPermission } from '../access'
import {
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_PURPOSES,
  type PaymentMethod,
} from '../lib/payment-methods'
import type { ResolvedPaymentOptions } from '../options'
import { PAYMENT_INSTRUCTIONS_SLUG } from '../slugs'
import { globalDescription, tr } from '../translations/labels'

type Row = {
  handle?: null | string
  link?: null | string
  method?: null | PaymentMethod
  name?: null | string
  qr?: unknown
}

/** A field shown for some methods only. */
const shownFor =
  (...methods: PaymentMethod[]) =>
  (_data: unknown, sibling: Row | undefined): boolean =>
    Boolean(sibling?.method) && methods.includes(sibling!.method!)

const PURPOSE_LABELS = {
  bookings: tr('payment:instructions.purposeBookings'),
  donations: tr('payment:instructions.purposeDonations'),
  orders: tr('payment:instructions.purposeOrders'),
} satisfies Record<(typeof PAYMENT_PURPOSES)[number], unknown>

const rowFields = (
  media: ResolvedPaymentOptions['slugs']['media'],
): Field[] => [
  {
    type: 'row',
    fields: [
      {
        name: 'method',
        type: 'select',
        required: true,
        options: PAYMENT_METHOD_OPTIONS.filter(
          (option) => option.value !== 'card',
        ),
        admin: { width: '40%' },
      },
      {
        name: 'offeredFor',
        type: 'select',
        hasMany: true,
        options: PAYMENT_PURPOSES.map((value) => ({
          label: PURPOSE_LABELS[value],
          value,
        })),
        admin: {
          description: tr('payment:instructions.offeredForDescription'),
          width: '60%',
        },
      },
    ],
  },
  // A check.
  {
    name: 'payee',
    type: 'text',
    admin: {
      condition: shownFor('check'),
      description: tr('payment:instructions.payeeDescription'),
    },
  },
  {
    name: 'mailTo',
    type: 'textarea',
    admin: {
      condition: shownFor('check'),
      description: tr('payment:instructions.mailToDescription'),
    },
  },
  // Zelle.
  {
    name: 'handle',
    type: 'text',
    // Few fields are compulsory; this is what a Zelle row means nothing
    // without, unless it has a code to scan.
    validate: ((value, { siblingData }) => {
      const row = siblingData as Row
      return row?.method === 'zelle' && !value?.trim() && !row.qr
        ? 'A Zelle row needs the address or number it is sent to, or a code to scan.'
        : true
    }) satisfies TextFieldSingleValidation,
    admin: {
      condition: shownFor('zelle'),
      description: tr('payment:instructions.handleDescription'),
    },
  },
  {
    name: 'recipientName',
    type: 'text',
    admin: {
      condition: shownFor('zelle'),
      description: tr('payment:instructions.recipientNameDescription'),
    },
  },
  // PayPal, and whatever else has a page of its own.
  {
    name: 'name',
    type: 'text',
    localized: true,
    validate: ((value, { req, siblingData }) =>
      (siblingData as Row)?.method === 'other' && !value?.trim()
        ? req.t('payment:instructions.nameRequired' as never)
        : true) satisfies TextFieldSingleValidation,
    admin: {
      condition: shownFor('other'),
      description: tr('payment:instructions.nameDescription'),
    },
  },
  {
    name: 'link',
    type: 'text',
    validate: ((value, { req, siblingData }) => {
      const row = siblingData as Row
      if (row?.method === 'paypal' && !value?.trim()) {
        return req.t('payment:instructions.paypalNeedsLink' as never)
      }
      return !value?.trim() || /^https:\/\//i.test(value.trim())
        ? true
        : req.t('payment:instructions.linkHttps' as never)
    }) satisfies TextFieldSingleValidation,
    admin: {
      condition: shownFor('paypal', 'other'),
      description: tr('payment:instructions.linkDescription'),
    },
  },
  {
    name: 'qr',
    type: 'upload',
    relationTo: media,
    admin: {
      condition: shownFor('zelle', 'paypal', 'other'),
      description: tr('payment:instructions.qrDescription'),
    },
  },
  // A bank transfer.
  {
    name: 'bankDetails',
    type: 'select',
    defaultValue: 'on-request',
    options: [
      {
        label: tr('payment:instructions.bankDetailsOnRequest'),
        value: 'on-request',
      },
      {
        label: tr('payment:instructions.bankDetailsPublished'),
        value: 'published',
      },
    ],
    admin: {
      condition: shownFor('bank-transfer'),
      description: tr('payment:instructions.bankDetailsDescription'),
    },
  },
  {
    name: 'contact',
    type: 'text',
    admin: {
      condition: (data, sibling: Row & { bankDetails?: string }) =>
        shownFor('bank-transfer')(data, sibling) &&
        sibling?.bankDetails !== 'published',
      description: tr('payment:instructions.contactDescription'),
    },
  },
  ...['accountName', 'bankName', 'routingNumber', 'accountNumber', 'swift'].map(
    (name): Field => ({
      name,
      type: 'text',
      // The form hides them, but the API would still answer them: a
      // withdrawn account number stays stored until staff clear it.
      access: {
        read: ({ req, siblingData }) =>
          (siblingData as undefined | { bankDetails?: string })?.bankDetails ===
            'published' || hasAnyPermission(req, 'managePaymentInstructions'),
      },
      admin: {
        condition: (data, sibling: Row & { bankDetails?: string }) =>
          shownFor('bank-transfer')(data, sibling) &&
          sibling?.bankDetails === 'published',
      },
    }),
  ),
  // Cash.
  {
    name: 'where',
    type: 'text',
    localized: true,
    admin: {
      condition: shownFor('cash'),
      description: tr('payment:instructions.whereDescription'),
    },
  },
  {
    name: 'note',
    type: 'textarea',
    localized: true,
    admin: {
      description: tr('payment:instructions.noteDescription'),
    },
  },
]

/**
 * How to pay the organization outside the processor: one row per method it takes, and each method
 * the fields that are true of it: a check's payee and where to mail it, a
 * Zelle address and its code, a PayPal link, bank details given on request
 * or published. The plugin words the sentences round them, once, in every
 * language (`wordPaymentInstruction`), so an address is an argument of a
 * sentence and is never translated. A method with no row is one the
 * organization does not take, and is not offered. Several `other` rows are
 * allowed; every named method has at most one.
 *
 * Where members send money is not an editorial matter: a changed address
 * redirects it. `payments.instructions`, which no role carries, writes it;
 * who last changed it is kept, with the history.
 */
export const paymentInstructions = ({
  slugs,
}: ResolvedPaymentOptions): GlobalConfig => ({
  slug: PAYMENT_INSTRUCTIONS_SLUG,
  access: {
    read: () => true,
    // Payload gives the versions `read`'s rule when none is set; a past
    // version holds bank details since withdrawn.
    readVersions: can('managePaymentInstructions'),
    update: can('managePaymentInstructions'),
  },
  admin: {
    description: globalDescription(
      (strings) => strings['instructions.globalDescription'],
    ),
  },
  fields: [
    {
      name: 'methods',
      type: 'array',
      labels: {
        plural: tr('payment:instructions.ways'),
        singular: tr('payment:instructions.way'),
      },
      validate: (value, { req }) => {
        const named = ((value ?? []) as Row[])
          .map((row) => row.method)
          .filter((method) => method && method !== 'other')
        return new Set(named).size === named.length
          ? true
          : req.t('payment:instructions.oneRowEach' as never)
      },
      fields: rowFields(slugs.media),
    },
    // Who last changed the instructions: Payload's authorship stamp, shown.
    createUpdatedByField({
      overrides: {
        admin: {
          description: tr('payment:instructions.changedByDescription'),
          hidden: false,
          position: 'sidebar',
          readOnly: true,
        },
      },
    }),
  ],
  // A history of where money was sent, and who changed it, is worth its rows.
  versions: { max: 50 },
})
