import type Stripe from 'stripe'

import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { configOf } from '@pravahaone/shared/payload'

/** One of a module's records that a Stripe payment paid for. */
export type RefundableRecord = {
  /** What of the payment this record holds, in the smallest unit of its currency. */
  amount: number
  collection: string
  doc: string
  /** How a person reads it in the inbox: "Donation of €25.00 from …". */
  label: string
}

/** The record a hook is asked about, and the payment that paid for it. */
type Marked = {
  paymentIntent: string
  record: RefundableRecord
  req: PayloadRequest
}

/**
 * How a module that takes Stripe payments meets refunds and disputes: which
 * records a payment paid for and, where an event settles what stands of a
 * record, how it is marked (none where a person handles every one). A
 * record is marked whatever else its payment paid for, and what a payment
 * leaves unsettled is raised for a person: a part refunded of a payment two
 * records shared. Events arrive more than once and out of order, so a
 * hook is asked for what Stripe holds when the event is handled, and
 * changes nothing where that is already so.
 */
export type RefundRegistration = {
  find: (args: {
    paymentIntent: string
    req: PayloadRequest
    stripe: Stripe
  }) => Promise<RefundableRecord[]>
  /** Marks the record disputed: the payer's bank holds `amount` of its payment, for `reason`. */
  markDisputed?: (
    args: Marked & { amount: number; reason: string },
  ) => Promise<void>
  /**
   * Records what went back of a record not refunded whole: `refunded` is
   * Stripe's count now, less once a refund failed. Asked of the one record
   * a payment paid for, and of each of several only once nothing went back.
   */
  markPartRefunded?: (args: Marked & { refunded: number }) => Promise<void>
  /** Marks the record refunded, and tells whoever it is owed to. */
  markRefunded?: (args: Marked) => Promise<void>
  /** The module, as the inbox names it. */
  owner: string
  /**
   * Tells the module's own people of a dispute that opened or settled. Asked
   * once for each, when its row is raised in the inbox, for every record
   * the payment paid for.
   */
  tellOfDispute?: (
    args: Marked & {
      dispute: Stripe.Dispute
      /** The row raised for it in the inbox. */
      inbox: number | string
      step: 'created' | 'lost' | 'won'
    },
  ) => Promise<void>
  /** Takes the dispute's mark back, the money returned. */
  unmarkDisputed?: (args: Marked) => Promise<void>
}

const KEY = 'pravaha.payment.refunds'

/**
 * Declare how a module's records meet refunds. The refund route reads the
 * registrations at request time, so modules register in any order, on the
 * config and never a process global.
 */
export const registerRefunds = (
  config: Config,
  registration: RefundRegistration,
): Config => {
  config.custom = {
    ...config.custom,
    [KEY]: [...refundsOf(config), registration],
  }
  return config
}

/** Every module's refund registration, in registration order. */
export const refundsOf = (
  source: Config | Payload | SanitizedConfig,
): readonly RefundRegistration[] =>
  (configOf(source).custom?.[KEY] as
    | readonly RefundRegistration[]
    | undefined) ?? []
