import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { getPayloadConfig } from '@pravahaone/shared/payload'

import type { PaymentMethod } from './lib/payment-methods'

/** A donation handed over in person beside another plugin's charge. */
export type CounterDonation = {
  /** In the smallest unit of `currency`. */
  amount: number
  currency: string
  donor: number | string
  givenWith?: string
  /** What `givenWith` is worth, in minor units; the receipt states it apart. */
  givenWithValue?: null | number
  /** A unique key, used as the donation's reference where it has none. */
  key: string
  /** The location the donation is for; none leaves it to the recorder. */
  location?: null | number | string
  method: PaymentMethod
  receivedAt: string
  reference?: null | string
  /** The caller's request, already allowed; the write joins its transaction. */
  req: PayloadRequest
}

type RecordedDonation = { collection: string; doc: string }

/**
 * A function that records an in-person donation as a donation, so that its
 * caller need not import the donation plugin.
 */
export type DonationRecorder = (
  donation: CounterDonation,
) => Promise<RecordedDonation>

const KEY = 'pravaha.payment.donationRecorder'

/** Sets the donation recorder on the config, never a global; the last wins. */
export const registerDonationRecorder = (
  config: Config,
  recorder: DonationRecorder,
): Config => {
  config.custom = { ...config.custom, [KEY]: recorder }
  return config
}

/** Returns the app's donation recorder, or `undefined` where none is set. */
export const getDonationRecorder = (
  source: Config | Payload | SanitizedConfig,
): DonationRecorder | undefined =>
  getPayloadConfig(source).custom?.[KEY] as DonationRecorder | undefined
