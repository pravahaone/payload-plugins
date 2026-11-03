import type { Payload, PayloadRequest } from 'payload'

import { PAYMENT_INSTRUCTIONS_SLUG } from '@pravahaone/payload-payment'

import {
  DEFAULT_PROCESSING_FEE_RATES,
  type ProcessingFeeRates,
} from '../lib/processing-fee'

/** The fee settings as the payment instructions keep them. */
export type ProcessingFeeSettings = {
  fixed?: null | number
  offered?: boolean | null
  percent?: null | number
  recurringPercent?: null | number
} | null

const rateOr = (value: null | number | undefined, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback

/**
 * The rates a donor's covered fee is worked out at, or `null` where the
 * organization does not offer to let donors cover it. A rate left empty is
 * the processor's standard one.
 */
export const processingFeeRatesOf = (
  settings: ProcessingFeeSettings | undefined,
): null | ProcessingFeeRates =>
  settings?.offered === false
    ? null
    : {
        fixed: Math.round(
          rateOr(settings?.fixed, DEFAULT_PROCESSING_FEE_RATES.fixed),
        ),
        percent: rateOr(
          settings?.percent,
          DEFAULT_PROCESSING_FEE_RATES.percent,
        ),
        recurringPercent: rateOr(
          settings?.recurringPercent,
          DEFAULT_PROCESSING_FEE_RATES.recurringPercent,
        ),
      }

/** The rates as the organization keeps them now, read as the server. */
export const processingFeeRates = async (
  payload: Payload,
  req?: PayloadRequest,
): Promise<null | ProcessingFeeRates> => {
  const global = (await payload.findGlobal({
    slug: PAYMENT_INSTRUCTIONS_SLUG as never,
    depth: 0,
    overrideAccess: true,
    req,
    select: { processingFee: true } as never,
  })) as { processingFee?: ProcessingFeeSettings }
  return processingFeeRatesOf(global.processingFee)
}
