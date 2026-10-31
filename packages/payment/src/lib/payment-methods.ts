import type { LabelFunction } from 'payload'

import type { PaymentTranslationKeys } from '../translations'

/**
 * How money reaches an organization, one list for donations, bookings and
 * orders, never naming the processor. `code` is the
 * UN/EDIFACT 4461 payment-means code; `label` is the English name a page
 * falls back to, and the panel words a method from the `payment` namespace.
 */
export const PAYMENT_METHODS = [
  { code: '10', label: 'Cash', value: 'cash' },
  { code: '20', label: 'Check', value: 'check' },
  { code: '48', label: 'Card', value: 'card' },
  { code: '30', label: 'Bank transfer (ACH, wire)', value: 'bank-transfer' },
  { code: '30', label: 'Zelle', value: 'zelle' },
  { code: '68', label: 'PayPal', value: 'paypal' },
  { code: 'ZZZ', label: 'Other', value: 'other' },
] as const

/** A value of the plugin's payment-method list. */
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value']

/** Select options labelled through `t`, so `lib` loads no translation file. */
export const PAYMENT_METHOD_OPTIONS = PAYMENT_METHODS.map(({ value }) => {
  const key: PaymentTranslationKeys = `payment:methods.${value}`
  const label: LabelFunction = ({ t }) => t(key as never)
  return { label, value }
})

/** Returns whether a value is one of the plugin's payment methods. */
export const isPaymentMethod = (value: unknown): value is PaymentMethod =>
  PAYMENT_METHODS.some((method) => method.value === value)

/** The methods a front desk offers, in the order a person meets them. */
export const COUNTER_PAYMENT_METHODS = [
  'cash',
  'check',
  'card',
  'zelle',
  'paypal',
  'other',
] as const satisfies readonly PaymentMethod[]

/** A method offered at a front desk. */
export type CounterPaymentMethod = (typeof COUNTER_PAYMENT_METHODS)[number]

/** Returns whether a value is a method offered at a front desk. */
export const isCounterPaymentMethod = (
  value: unknown,
): value is CounterPaymentMethod =>
  COUNTER_PAYMENT_METHODS.some((method) => method === value)

/** The methods whose entry must carry a reference: a check, whose number a bank export carries. */
const REFERENCE_REQUIRED_METHODS: readonly PaymentMethod[] = ['check']

/** Whether an entry by this method must carry a reference. */
export const paymentReferenceRequired = (method: unknown): boolean =>
  REFERENCE_REQUIRED_METHODS.some((required) => required === method)

/** Who wrote a payment entry: a person, the processor, or an allocation from the payments inbox. */
export const PAYMENT_ENTRY_SOURCES = ['staff', 'processor', 'inbox'] as const

/** A value of the payment-entry source list. */
type PaymentEntrySource = (typeof PAYMENT_ENTRY_SOURCES)[number]

/** One payment toward something owed, as a ledger stores it. */
export type PaymentEntry = {
  /** In the smallest unit of the ledger's currency. */
  amount: number
  enteredBy?: { id: number | string } | null | number | string
  id?: null | string
  method: PaymentMethod
  note?: null | string
  /** The processor's own name for the instrument, where the processor took it. */
  processorMethod?: null | string
  receivedAt: string
  reference?: null | string
  source: PaymentEntrySource
}

/** What a ledger's entries add up to. */
export const sumPaymentEntries = (
  entries: null | readonly Pick<PaymentEntry, 'amount'>[] | undefined,
): number =>
  (entries ?? []).reduce((total, entry) => total + (entry.amount ?? 0), 0)

/** The entries ready to be written back whole, a populated `enteredBy` as its id. */
export const bareEntries = (
  entries: null | readonly PaymentEntry[] | undefined,
): PaymentEntry[] =>
  (entries ?? []).map((entry) => ({
    ...entry,
    enteredBy:
      typeof entry.enteredBy === 'object' && entry.enteredBy
        ? entry.enteredBy.id
        : (entry.enteredBy ?? null),
  }))

/** What a way to pay may be offered for; a row that names none is offered for all. */
export const PAYMENT_PURPOSES = ['donations', 'bookings', 'orders'] as const

/** A value of the payment-purpose list. */
export type PaymentPurpose = (typeof PAYMENT_PURPOSES)[number]

/**
 * One way the organization is paid outside the processor, as a reader is
 * shown it: the plugin's sentences in the reader's language, with an
 * address, a handle or a number never translated.
 */
export type PaymentInstruction = {
  /** The lines, the link and the note, one per line, as a mail prints them. */
  instructions: string
  /** The method's name in the reader's language, or the row's own for `other`. */
  label: string
  /** The sentences and details, without the link and the note. */
  lines: string[]
  /** Where to pay or to read more: a PayPal link, a giving platform's page. */
  link?: string
  method: PaymentMethod
  /** The organization's own short remark, in the reader's language. */
  note?: string
  /** An image to scan, as a URL. */
  qr?: string
}

/** The declared method's payment instructions where the organization takes it, every row otherwise. */
export const instructionsToShow = (
  all: readonly PaymentInstruction[],
  declared: null | PaymentMethod | undefined,
): PaymentInstruction[] => {
  const chosen = all.filter((row) => row.method === declared)
  return chosen.length > 0 ? chosen : [...all]
}

/** How many days apart a typed payment and a read one may be dated and still match. */
export const ATTACH_WINDOW_DAYS = 5

/** The dates between which a typed payment may be the one a source read on `receivedAt`. */
export const attachWindow = (
  receivedAt: string,
): { from: string; until: string } => {
  const at = new Date(receivedAt).getTime()
  const span = ATTACH_WINDOW_DAYS * 24 * 60 * 60 * 1000
  return {
    from: new Date(at - span).toISOString(),
    until: new Date(at + span).toISOString(),
  }
}
