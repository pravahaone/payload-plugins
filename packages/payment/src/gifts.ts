import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { configOf } from '@pravahaone/shared/payload'

import type { PaymentMethod } from './lib/payment-methods'

/**
 * A gift handed over in person beside another module's charge, as at a desk.
 */
export type CounterGift = {
  /** In the smallest unit of `currency`. */
  amount: number
  currency: string
  donor: number | string
  givenWith?: string
  /** What `givenWith` is worth, in minor units; the receipt states it apart from the gift. */
  givenWithValue?: null | number
  /** A key no other gift carries: the donation's reference when the gift has none of its own. */
  key: string
  /** Where the gift was given; none is the ledger's default. */
  location?: null | number | string
  method: PaymentMethod
  receivedAt: string
  reference?: null | string
  /** The request of whoever enters the gift, already allowed to; the write joins its transaction. */
  req: PayloadRequest
}

type RecordedGift = { collection: string; doc: string }

/** Records an in-person gift as a donation, without its caller importing the donation module. */
export type GiftRecorder = (gift: CounterGift) => Promise<RecordedGift>

const KEY = 'pravaha.payment.gifts'

/** Sets the gift recorder on the config, never a global; the last one wins. */
export const registerGiftRecorder = (
  config: Config,
  recorder: GiftRecorder,
): Config => {
  config.custom = { ...config.custom, [KEY]: recorder }
  return config
}

/** The site's gift recorder, or none where no module keeps donations. */
export const giftRecorderOf = (
  source: Config | Payload | SanitizedConfig,
): GiftRecorder | undefined =>
  configOf(source).custom?.[KEY] as GiftRecorder | undefined
