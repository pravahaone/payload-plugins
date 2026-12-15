import type { Endpoint, Payload, PayloadRequest } from 'payload'

import {
  PAYMENT_PURPOSES,
  type PaymentInstruction,
  type PaymentMethod,
  type PaymentPurpose,
} from '../lib/payment-methods'
import { paymentOptions } from '../options'
import { textIn } from './text-in'
import { offeredFor, wordPaymentInstruction } from './wording'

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
export const paymentInstructionsFor = async (
  payload: Payload,
  locale: string,
  req?: PayloadRequest,
  purpose?: PaymentPurpose,
): Promise<PaymentInstruction[]> => {
  const rows = paymentOptions(payload).waysToPay.filter((row) =>
    offeredFor(row, purpose),
  )
  if (rows.length === 0) return []
  // A payee the site cannot read words the rows as they are.
  const identity =
    (await paymentOptions(payload)
      .payee?.(payload, req)
      .catch(() => null)) ?? {}
  return rows.flatMap((row) => {
    const worded = wordPaymentInstruction(
      {
        ...row,
        name: textIn(row.name, locale, payload),
        note: textIn(row.note, locale, payload),
        where: textIn(row.where, locale, payload),
      },
      locale,
      identity,
    )
    return worded ? [worded] : []
  })
}

/**
 * The methods the organization takes for `purpose`, from the rows it
 * lists: what a member may say they paid by, whatever language they read.
 * `req` is the caller's, kept for the callers that pass it.
 */
export const methodsOfferedFor = (
  payload: Payload,
  purpose: PaymentPurpose,
  _req?: PayloadRequest,
): Promise<PaymentMethod[]> =>
  Promise.resolve([
    ...new Set(
      paymentOptions(payload).waysToPay.flatMap((row) =>
        row.method && offeredFor(row, purpose) ? [row.method] : [],
      ),
    ),
  ])

/**
 * `GET /api/payment-instructions?locale=&for=`: public: everything it
 * answers is what the organization publishes so that people can pay it.
 * The sentences are the plugin's and are made on the server; a bank
 * account's details are in them only while the site publishes them.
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
        instructions: await paymentInstructionsFor(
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
