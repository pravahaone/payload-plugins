import type { LocalizedLabel } from '@pravahaone/shared'

import { PAYMENT_PURPOSES, type PaymentMethod } from '../lib/payment-methods'
import type { PaymentInstructionRow } from './wording'

/** The methods a way to pay may be: every one but the processor's card. */
const METHODS = [
  'cash',
  'check',
  'bank-transfer',
  'zelle',
  'paypal',
  'other',
] as const satisfies readonly Exclude<PaymentMethod, 'card'>[]

/** A bank transfer's account details, kept only while they are published. */
const ACCOUNT_FIELDS = [
  'accountName',
  'accountNumber',
  'bankName',
  'routingNumber',
  'swift',
] as const

const trimText = (value: null | string | undefined): string =>
  typeof value === 'string' ? value.trim() : ''

/** Returns a translated text in `locale` itself, with no fallback. */
const getTextInLocale = (
  text: LocalizedLabel | null | undefined,
  locale: string,
) => (typeof text === 'string' ? text : (text?.[locale] ?? '')).trim()

/**
 * Refuses a row that is malformed or would say nothing, naming the option
 * and the row.
 */
const assertValidWayToPay = (
  row: PaymentInstructionRow,
  index: number,
  defaultLocale: string,
): void => {
  const at = `payment: waysToPay[${index}]`
  const method = row.method
  if (!METHODS.some((known) => known === method)) {
    throw new Error(
      `${at}.method must be one of ${METHODS.join(', ')}, not ${String(method)}.`,
    )
  }
  for (const purpose of row.offeredFor ?? []) {
    if (!PAYMENT_PURPOSES.some((known) => known === purpose)) {
      const known = PAYMENT_PURPOSES.join(', ')
      throw new Error(`${at}.offeredFor holds ${purpose}; use ${known}.`)
    }
  }
  const link = trimText(row.link)
  if (link && !/^https:\/\//i.test(link)) {
    throw new Error(`${at}.link must start with https://, not ${link}.`)
  }
  const qr = trimText(row.qr)
  if (qr && !/^(https:\/\/|\/)/i.test(qr)) {
    throw new Error(`${at}.qr must start with https:// or /, not ${qr}.`)
  }
  const shown = row.bankDetails
  if (shown && shown !== 'on-request' && shown !== 'published') {
    throw new Error(
      `${at}.bankDetails must be on-request or published, not ${String(shown)}.`,
    )
  }
  // The rows that would say nothing a person could act on.
  if (method === 'zelle' && !trimText(row.handle) && !qr) {
    throw new Error(`${at} is a Zelle row with no handle and no qr.`)
  }
  if (method === 'paypal' && !link) {
    throw new Error(`${at} is a PayPal row with no link.`)
  }
  if (method === 'other' && !getTextInLocale(row.name, defaultLocale)) {
    throw new Error(`${at}.name is empty in ${defaultLocale}.`)
  }
}

/**
 * Returns the `waysToPay` option as the plugin uses it: each row checked at
 * start-up, a second row for a named method refused, and a bank transfer's
 * account details dropped unless they are published, so that nothing
 * downstream can send them.
 */
export const resolveWaysToPay = (
  rows: readonly PaymentInstructionRow[] | undefined,
  defaultLocale: string,
): PaymentInstructionRow[] => {
  const seen = new Set<string>()
  return (rows ?? []).map((row, index) => {
    assertValidWayToPay(row, index, defaultLocale)
    const method = row.method!
    if (method !== 'other' && seen.has(method)) {
      throw new Error(
        `payment: waysToPay[${index}] is a second ${method} row; list it once.`,
      )
    }
    seen.add(method)
    const kept: PaymentInstructionRow = {
      ...row,
      ...(row.offeredFor ? { offeredFor: [...row.offeredFor] } : {}),
    }
    if (row.bankDetails !== 'published') {
      for (const field of ACCOUNT_FIELDS) delete kept[field]
    }
    return kept
  })
}
