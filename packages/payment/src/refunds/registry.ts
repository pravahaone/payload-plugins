import type { Config, Payload, PayloadRequest, SanitizedConfig } from 'payload'

import { configOf } from '@pravahaone/shared/payload'

/** One of a module's records that a payment paid for. */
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
  /** The processor's id of the payment, e.g. Stripe's payment intent. */
  paymentId: string
  processor: string
  record: RefundableRecord
  req: PayloadRequest
}

/** A dispute as the processor holds it; `reason` is the processor's own code. */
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
 * How a module that takes payments meets refunds and disputes: which
 * records a payment paid for, and how each is marked (no hook: a person
 * handles it). What a payment leaves unsettled is raised for a person.
 * Events repeat and arrive out of order, so a hook reads what the
 * processor holds now and changes nothing already so.
 */
export type RefundRegistration = {
  find: (args: {
    paymentId: string
    processor: string
    req: PayloadRequest
  }) => Promise<RefundableRecord[]>
  /** Marks the record disputed: the payer's bank holds `amount` of its payment, for `reason`. */
  markDisputed?: (
    args: Marked & { amount: number; reason: string },
  ) => Promise<void>
  /** Records what went back of a record not refunded whole (`refunded`, the processor's count now); asked of several records only while nothing went back. */
  markPartRefunded?: (args: Marked & { refunded: number }) => Promise<void>
  /** Marks the record refunded, and tells whoever it is owed to. */
  markRefunded?: (args: Marked) => Promise<void>
  /** The module, as the inbox names it. */
  owner: string
  /** Tells the module's people of a dispute that opened or settled, once each, for every record the payment paid for. */
  tellOfDispute?: (
    args: Marked & {
      dispute: PaymentDispute
      /** The row raised for it in the inbox. */
      inbox: number | string
      step: 'created' | 'lost' | 'won'
    },
  ) => Promise<void>
  /** Takes the dispute's mark back, the money returned. */
  unmarkDisputed?: (args: Marked) => Promise<void>
}

const KEY = 'pravaha.payment.refunds'

/** Declares how a module's records meet refunds, on the config; read at request time, so the order is free. */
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
