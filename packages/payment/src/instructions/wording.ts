import { formatMessage } from '@pravahaone/payload-messaging/server'

import bn from '../../messages/bn.json' with { type: 'json' }
import en from '../../messages/en.json' with { type: 'json' }
import es from '../../messages/es.json' with { type: 'json' }
import fr from '../../messages/fr.json' with { type: 'json' }
import hi from '../../messages/hi.json' with { type: 'json' }
import ta from '../../messages/ta.json' with { type: 'json' }
import te from '../../messages/te.json' with { type: 'json' }
import type {
  PaymentInstruction,
  PaymentMethod,
  PaymentPurpose,
} from '../lib/payment-methods'
import type { Payee } from '../options'

type Words = (typeof en)['payment']

const WORDS: Record<string, Words> = {
  bn: bn.payment,
  en: en.payment,
  es: es.payment,
  fr: fr.payment,
  hi: hi.payment,
  ta: ta.payment,
  te: te.payment,
}

/**
 * Returns the plugin's strings for ways to pay in a locale; English where it
 * ships none.
 */
const paymentWords = (locale: string): Words => WORDS[locale] ?? en.payment

/**
 * A row of the `payment-instructions` global as it is stored: the method, and the fields that are true of it. Few are
 * compulsory: a sentence is built from the parts that are there, and a part
 * that is missing is a sentence not said.
 */
export type PaymentInstructionRow = {
  accountName?: null | string
  accountNumber?: null | string
  bankDetails?: 'on-request' | 'published' | null
  bankName?: null | string
  contact?: null | string
  handle?: null | string
  link?: null | string
  mailTo?: null | string
  method?: null | PaymentMethod
  name?: null | string
  note?: null | string
  offeredFor?: null | PaymentPurpose[]
  payee?: null | string
  qr?: null | number | string | { url?: null | string }
  recipientName?: null | string
  routingNumber?: null | string
  swift?: null | string
  where?: null | string
}

const said = (value: null | string | undefined): string | undefined =>
  value?.trim() || undefined

const linesOf = (value: null | string | undefined): string[] =>
  (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/** The URL of a row's image, when the upload came populated. */
const qrOf = (row: PaymentInstructionRow): string | undefined =>
  typeof row.qr === 'object' && row.qr ? said(row.qr.url) : undefined

/**
 * Returns whether a row is offered for a purpose: one that names none is
 * offered for all.
 */
export const offeredFor = (
  row: Pick<PaymentInstructionRow, 'offeredFor'>,
  purpose?: PaymentPurpose,
): boolean =>
  !purpose || !row.offeredFor?.length || row.offeredFor.includes(purpose)

/**
 * A stored row as a reader is shown it, or `null` for a row that says
 * nothing a person could act on.
 */
export const wordPaymentInstruction = (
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
    const address = linesOf(row.mailTo)
    const mailTo = address.length ? address : (identity.addressLines ?? [])
    if (payee) lines.push(say(words.check.payable, { payee }))
    if (mailTo.length) lines.push(words.check.mailTo, ...mailTo)
    if (!lines.length) lines.push(words.check.noDetails)
  } else if (method === 'zelle') {
    const handle = said(row.handle)
    const name = said(row.recipientName)
    const qr = qrOf(row)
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
    lines.push(said(row.where) ?? words.cash.inPerson)
  } else {
    const name = said(row.name)
    if (!name) return null
    label = name
  }

  // A link belongs to the rows that pay or read more through one.
  if (method !== 'paypal' && method !== 'other') link = undefined
  const note = said(row.note)
  const qr =
    method === 'zelle' || method === 'paypal' || method === 'other'
      ? qrOf(row)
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
