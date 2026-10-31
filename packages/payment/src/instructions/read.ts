import { isolateObjectProperty } from 'payload'
import type { Endpoint, Payload, PayloadRequest } from 'payload'

import {
  PAYMENT_PURPOSES,
  type PaymentInstruction,
  type PaymentMethod,
  type PaymentPurpose,
} from '../lib/payment-methods'
import { paymentOptions } from '../options'
import { PAYMENT_INSTRUCTIONS_SLUG } from '../slugs'
import {
  offeredFor,
  wordPaymentInstruction,
  type PaymentInstructionRow,
} from './wording'

const isPurpose = (value: unknown): value is PaymentPurpose =>
  PAYMENT_PURPOSES.some((purpose) => purpose === value)

/**
 * The organization's ways to pay outside the processor, worded for a reader: in the order the admin keeps them, those offered for the
 * purpose asked about, in the reader's language. The plugin's sentences
 * come in every language; the organization's own note and names fall back
 * to the default language where a row has none in theirs. Empty when the
 * site has written none, which is how a page knows to say nothing.
 */
export const paymentInstructionsFor = async (
  payload: Payload,
  locale: string,
  req?: PayloadRequest,
  purpose?: PaymentPurpose,
): Promise<PaymentInstruction[]> => {
  const global = (await payload.findGlobal({
    slug: PAYMENT_INSTRUCTIONS_SLUG as never,
    // The code to scan is an upload; its URL is what a reader needs.
    depth: 1,
    fallbackLocale: (payload.config.localization
      ? payload.config.localization.defaultLocale
      : undefined) as never,
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as { methods?: null | PaymentInstructionRow[] }
  const rows = (global.methods ?? []).filter((row) => offeredFor(row, purpose))
  if (rows.length === 0) return []
  // A payee the site cannot read words the rows as they are.
  const identity =
    (await paymentOptions(payload)
      .payee?.(payload, req)
      .catch(() => null)) ?? {}
  return rows.flatMap((row) => {
    const worded = wordPaymentInstruction(row, locale, identity)
    return worded ? [worded] : []
  })
}

/**
 * The methods the organization takes for `purpose`, from the rows it wrote:
 * what a member may say they paid by, whatever language they read.
 */
export const methodsOfferedFor = async (
  payload: Payload,
  purpose: PaymentPurpose,
  req?: PayloadRequest,
): Promise<PaymentMethod[]> => {
  const global = (await payload.findGlobal({
    slug: PAYMENT_INSTRUCTIONS_SLUG as never,
    depth: 0,
    overrideAccess: true,
    req,
  })) as { methods?: null | PaymentInstructionRow[] }
  return [
    ...new Set(
      (global.methods ?? []).flatMap((row) =>
        row.method && offeredFor(row, purpose) ? [row.method] : [],
      ),
    ),
  ]
}

/**
 * `GET /api/payment-instructions?locale=&for=`: public, as the global is:
 * everything it answers is what the organization publishes so that people
 * can pay it. A page asks here and not the global itself, because the
 * sentences are the plugin's and are made on the server.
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
