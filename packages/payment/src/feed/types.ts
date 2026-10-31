import type { Payload } from 'payload'

import type { BankProfile } from '../lib/bank-csv'

/** One transaction on a linked account, as a bank feed reports it. */
export type BankFeedTransaction = {
  /** Signed, in the smallest unit of `currency`: money in is positive. */
  amount: number
  currency: string
  description: string
  /** The feed's id for it: the same while it is pending and once it posts. */
  id: string
  status: 'pending' | 'posted' | 'void'
  transactedAt: string
}

/** One of the organization's own bank accounts, as its feed links it. */
export type BankFeedAccount = {
  id: string
  institution: string
  last4: null | string
  name: null | string
  refreshedAt: null | string
  /**
   * How the aggregator's last fetch from the bank went; `failed` means the
   * feed is reading old transactions.
   */
  refreshStatus: 'failed' | 'pending' | 'succeeded' | null
  /**
   * `active` is read; anything else (the bank's consent lapsed, the link was
   * cut) is not, and needs linking again.
   */
  status: 'active' | 'disconnected' | 'inactive'
}

/**
 * What a page needs to open the aggregator's own window and link an account
 * there.
 */
export type BankFeedLink = {
  clientSecret: string
  processor: 'stripe'
  publishableKey: string
}

/**
 * A bank feed: the bank's own record of the money, read without a person,
 * through an aggregator such as Stripe Financial Connections.
 */
export type BankFeed = {
  accounts: (args: { payload: Payload }) => Promise<BankFeedAccount[]>
  /**
   * How many days back each read looks: long enough for a pending
   * transaction to post or be voided.
   * @default 30
   */
  days?: number
  /**
   * Starts linking an account: the aggregator's window takes the bank login,
   * never the app.
   */
  link: (args: { payload: Payload }) => Promise<BankFeedLink>
  /** The inbox's source for the feed's payments, such as `feed:stripe`. */
  key: string
  /**
   * The processor whose keys the feed reads through; the plugin throws at
   * start-up when it is not in `processors`.
   */
  processor?: 'stripe'
  /**
   * How the bank words a payment; a feed has no type column, so only the
   * description is matched.
   */
  profile: BankProfile
  /**
   * The processor's webhook events that say the feed has new transactions;
   * each queues a read.
   */
  refreshedBy?: readonly string[]
  /**
   * Returns every transaction on the linked accounts transacted on or after
   * `since`.
   */
  transactions: (args: {
    payload: Payload
    since: Date
  }) => Promise<BankFeedTransaction[]>
}
