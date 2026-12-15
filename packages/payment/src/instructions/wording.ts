import { formatMessage } from '@pravahaone/payload-messaging/server'
import { getLocalizedLabel, type LocalizedLabel } from '@pravahaone/shared'

import type {
  PaymentInstruction,
  PaymentMethod,
  PaymentPurpose,
} from '../lib/payment-methods'
import { getServerPaymentMessages, type PaymentMessages } from '../messages'
import type { Payee } from '../options'

type Words = PaymentMessages['payment']

/**
 * Returns the plugin's strings for ways to pay in a locale; English where it
 * ships none.
 */
const paymentWords = (locale: string): Words =>
  getServerPaymentMessages(locale).payment

/**
 * One way to pay, as the app lists it in the plugin's `waysToPay` option: the
 * method, and the fields that are true of it. Few are compulsory: a
 * sentence is built from the parts that are there, and a part that is
 * missing is a sentence not said. `name`, `where` and `note` are the
 * organization's own words, one string or a record by locale code.
 */
export type PaymentInstructionRow = {
  /**
   * A bank transfer's account holder, sent only while `bankDetails` is
   * `published`.
   */
  accountName?: null | string
  /** Sent only while `bankDetails` is `published`. */
  accountNumber?: null | string
  /**
   * Whether a bank transfer's account details are published or asked for.
   * A routing and account number on a public page is what check and debit
   * fraud starts from.
   * @default 'on-request'
   */
  bankDetails?: 'on-request' | 'published' | null
  /** Sent only while `bankDetails` is `published`. */
  bankName?: null | string
  /** Whom to ask for the bank details: an email address or a phone. */
  contact?: null | string
  /** The email address or phone number Zelle payments go to. */
  handle?: null | string
  /** Where a person pays, or reads more: `https://` only. */
  link?: null | string
  /**
   * Where a check is mailed, one line of the address per line; none, the
   * `payee` option's.
   */
  mailTo?: null | string
  /** Any method but `card`, which is the processor's. */
  method?: null | PaymentMethod
  /** What an `other` row is called, as a person reads it. */
  name?: LocalizedLabel | null
  /** One short remark of the organization's own ("Allow five days"). */
  note?: LocalizedLabel | null
  /** What the row is offered for; none, everything. */
  offeredFor?: null | PaymentPurpose[]
  /** Whom a check is made out to; none, the `payee` option's. */
  payee?: null | string
  /**
   * A code to scan, as the bank's or PayPal's app gives it: the URL of an
   * image, `https://…` or a path the app serves such as `/zelle.png`.
   */
  qr?: null | string
  /** The name the payer's bank shows for a Zelle address. */
  recipientName?: null | string
  /** Sent only while `bankDetails` is `published`. */
  routingNumber?: null | string
  /** Sent only while `bankDetails` is `published`. */
  swift?: null | string
  /** Where cash is taken, as a sentence; none, "Pay in cash when you come." */
  where?: LocalizedLabel | null
}

const said = (
  value: LocalizedLabel | null | undefined,
  locale = 'en',
): string | undefined =>
  (typeof value === 'string' || !value
    ? value
    : getLocalizedLabel(value, locale, locale)
  )?.trim() || undefined

const splitLines = (value: null | string | undefined): string[] =>
  (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Returns whether a row is offered for a purpose: one that names none is
 * offered for all.
 */
export const isOfferedFor = (
  row: Pick<PaymentInstructionRow, 'offeredFor'>,
  purpose?: PaymentPurpose,
): boolean =>
  !purpose || !row.offeredFor?.length || row.offeredFor.includes(purpose)

/**
 * Returns a row as a reader is shown it, or `null` for a row that says
 * nothing a person could act on. The organization's own words are read in
 * `locale`, else the first language they are given in.
 */
export const formatPaymentInstruction = (
  row: PaymentInstructionRow,
  locale: string,
  identity: Payee = {},
): null | PaymentInstruction => {
  const { method } = row
  if (!method) return null
  const words = paymentWords(locale)
  const say = (message: string, values: Record<string, string> = {}) =>
    formatMessage(locale, message, values)
  const lines: string[] = []
  let label: string = words.methods[method as keyof Words['methods']] ?? method
  let link = said(row.link)

  if (method === 'check') {
    const payee = said(row.payee) ?? identity.name
    const address = splitLines(row.mailTo)
    const mailTo = address.length ? address : (identity.addressLines ?? [])
    if (payee) lines.push(say(words.check.payable, { payee }))
    if (mailTo.length) lines.push(words.check.mailTo, ...mailTo)
    if (!lines.length) lines.push(words.check.noDetails)
  } else if (method === 'zelle') {
    const handle = said(row.handle)
    const name = said(row.recipientName)
    const qr = said(row.qr)
    if (handle) lines.push(say(words.zelle.sendTo, { handle }))
    if (name) lines.push(say(words.zelle.shownAs, { name }))
    if (qr) lines.push(handle ? words.zelle.scan : words.zelle.scanOnly)
    if (!handle && !qr) return null
  } else if (method === 'paypal') {
    if (!link) return null
    lines.push(words.paypal.link)
  } else if (method === 'bank-transfer') {
    const bank = words.bankTransfer
    if (row.bankDetails === 'published') {
      const detail = (label: string, value: null | string | undefined) => {
        const given = said(value)
        if (given) lines.push(say(bank.detail, { label, value: given }))
      }
      detail(bank.accountName, row.accountName)
      detail(bank.bankName, row.bankName)
      detail(bank.routingNumber, row.routingNumber)
      detail(bank.accountNumber, row.accountNumber)
      detail(bank.swift, row.swift)
    }
    // Nothing published, or nothing typed: the details are asked for.
    if (!lines.length) {
      const contact = said(row.contact)
      lines.push(
        contact ? say(bank.onRequestFrom, { contact }) : bank.onRequest,
      )
    }
  } else if (method === 'cash') {
    lines.push(said(row.where, locale) ?? words.cash.inPerson)
  } else {
    const name = said(row.name, locale)
    if (!name) return null
    label = name
  }

  // A link belongs to the rows that pay or read more through one.
  if (method !== 'paypal' && method !== 'other') link = undefined
  const note = said(row.note, locale)
  const qr =
    method === 'zelle' || method === 'paypal' || method === 'other'
      ? said(row.qr)
      : undefined

  return {
    instructions: [
      ...lines,
      ...(link ? [link] : []),
      ...(note ? [note] : []),
    ].join('\n'),
    label,
    lines,
    ...(link ? { link } : {}),
    method,
    ...(note ? { note } : {}),
    ...(qr ? { qr } : {}),
  }
}
