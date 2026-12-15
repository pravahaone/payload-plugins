import type { Endpoint, Payload, PayloadRequest } from 'payload'

import {
  PAYMENT_PURPOSES,
  type PaymentInstruction,
  type PaymentMethod,
  type PaymentPurpose,
} from '../lib/payment-methods'
import { getPaymentOptions } from '../options'
import { getLocalizedText } from './get-localized-text'
import { isOfferedFor, formatPaymentInstruction } from './wording'

const isPurpose = (value: unknown): value is PaymentPurpose =>
  PAYMENT_PURPOSES.some((purpose) => purpose === value)

/**
 * Returns the organization's ways to pay outside the processor offered for
 * `purpose`, worded for a reader in `locale`, in the order the `waysToPay`
 * option lists them. The plugin's sentences come in every language; the
 * organization's own note and names, where a row has none in the reader's
 * language, are in the language the app falls back to. Empty when the app
 * lists none, which is how a page knows to say nothing.
 */
export const getPaymentInstructions = async (
  payload: Payload,
  locale: string,
  req?: PayloadRequest,
  purpose?: PaymentPurpose,
): Promise<PaymentInstruction[]> => {
  const rows = getPaymentOptions(payload).waysToPay.filter((row) =>
    isOfferedFor(row, purpose),
  )
  if (rows.length === 0) return []
  // Where the `payee` function fails, the rows are worded as they are.
  const identity =
    (await getPaymentOptions(payload)
      .payee?.(payload, req)
      .catch(() => null)) ?? {}
  return rows.flatMap((row) => {
    const worded = formatPaymentInstruction(
      {
        ...row,
        name: getLocalizedText(row.name, locale, payload),
        note: getLocalizedText(row.note, locale, payload),
        where: getLocalizedText(row.where, locale, payload),
      },
      locale,
      identity,
    )
    return worded ? [worded] : []
  })
}

/**
 * Returns the methods the organization takes for `purpose`, from the rows
 * it lists: what a member may say they paid by, whatever language they read.
 * `req` is the caller's, kept for the callers that pass it.
 */
export const getOfferedMethods = (
  payload: Payload,
  purpose: PaymentPurpose,
  _req?: PayloadRequest,
): Promise<PaymentMethod[]> =>
  Promise.resolve([
    ...new Set(
      getPaymentOptions(payload).waysToPay.flatMap((row) =>
        row.method && isOfferedFor(row, purpose) ? [row.method] : [],
      ),
    ),
  ])

/**
 * The `GET /api/payment-instructions?locale=&for=` endpoint, which anyone
 * may call: everything it answers is what the organization publishes so
 * that people can pay it. The sentences are the plugin's and are made on the
 * server; a bank account's details are in them only while `bankDetails` is
 * `'published'`.
 */
export const paymentInstructionsEndpoint: Endpoint = {
  handler: async (req) => {
    const params = req.searchParams
    const asked = params.get('for')
    const locales = req.payload.config.localization
      ? req.payload.config.localization.localeCodes
      : []
    const wanted = params.get('locale') ?? ''
    const locale = locales.includes(wanted)
      ? wanted
      : req.payload.config.localization
        ? req.payload.config.localization.defaultLocale
        : 'en'
    // answer: the published ways to pay, worded for the reader
    return Response.json(
      {
        instructions: await getPaymentInstructions(
          req.payload,
          locale,
          req,
          isPurpose(asked) ? asked : undefined,
        ),
      },
      { headers: { 'Cache-Control': 'public, max-age=60' } },
    )
  },
  method: 'get',
  path: '/payment-instructions',
}
