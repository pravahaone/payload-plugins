import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { getPayloadConfig } from '@pravahaone/shared/payload'

/** One of a plugin's records that a payment paid for. */
export type RefundableRecord = {
  /** What of the payment this record holds, in minor units of its currency. */
  amount: number
  collection: string
  doc: string
  /** How a person reads it in the inbox: "Donation of €25.00 from …". */
  label: string
}

/** The record a hook is asked about, and the payment that paid for it. */
type Marked = {
  /** The processor's id of the payment, such as Stripe's payment intent. */
  paymentId: string
  processor: string
  record: RefundableRecord
  req: PayloadRequest
}

/** A dispute as the processor holds it; `reason` is the processor's code. */
export type PaymentDispute = {
  /** What the payer's bank disputes, in the smallest unit of `currency`. */
  amount: number
  currency: string
  /** When evidence is due, where the processor names a date. */
  dueBy?: string
  id: string
  reason: string
}

/**
 * How a plugin handles refunds and disputes: `find` returns the records a
 * payment paid for, and hooks mark them (with none, a person does). Events
 * repeat and arrive out of order: a hook sets what the processor holds now.
 */
export type RefundRegistration = {
  find: (args: {
    paymentId: string
    processor: string
    req: PayloadRequest
  }) => Promise<RefundableRecord[]>
  /** Marks the record disputed: the bank holds `amount` of it, for `reason`. */
  markDisputed?: (
    args: Marked & { amount: number; reason: string },
  ) => Promise<void>
  /**
   * Records a part refund (`refunded`, the processor's total now); for a
   * payment of several records, called only while that total is 0.
   */
  markPartRefunded?: (args: Marked & { refunded: number }) => Promise<void>
  /** Marks the record refunded, and tells whoever it is owed to. */
  markRefunded?: (args: Marked) => Promise<void>
  /** The plugin's name, as the inbox shows it. */
  owner: string
  /** Tells staff, once per record, of a dispute that opened or settled. */
  tellOfDispute?: (
    args: Marked & {
      dispute: PaymentDispute
      /** The id of the payments inbox document raised for it. */
      inbox: number | string
      step: 'created' | 'lost' | 'won'
    },
  ) => Promise<void>
  /** Takes the dispute's mark back, the money returned. */
  unmarkDisputed?: (args: Marked) => Promise<void>
}

const KEY = 'pravaha.payment.refunds'

/** Registers a plugin's refund hooks on the config, read at request time. */
export const registerRefunds = (
  config: Config,
  registration: RefundRegistration,
): Config => {
  config.custom = {
    ...config.custom,
    [KEY]: [...getRefunds(config), registration],
  }
  return config
}

/** Returns every plugin's refund registration, in registration order. */
export const getRefunds = (
  source: Config | Payload | SanitizedConfig,
): readonly RefundRegistration[] =>
  (getPayloadConfig(source).custom?.[KEY] as
    | readonly RefundRegistration[]
    | undefined) ?? []
