import { Cron } from 'croner'

import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  defineOptionsStore,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

import type { BankFeed } from './feed/types'
import { resolveWaysToPay } from './instructions/ways-to-pay'
import type { PaymentInstructionRow } from './instructions/wording'
import type { BankProfile } from './lib/bank-csv'
import { resolveCurrencyCode } from './lib/currencies'
import type { StripeAdapter } from './stripe/adapter'

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * The permissions that decide who links the organization's bank account and
 * who reconciles payments.
 */
export type PaymentAccess = {
  /**
   * Whether the person may link the organization's own bank account to the
   * bank feed. Where money is sent is the `waysToPay` option, which no
   * permission changes.
   */
  managePaymentInstructions: Permission
  /**
   * Whether the person may reconcile the payments inbox: read what arrived,
   * import a bank export, set a payment aside and pair payers.
   */
  reconcilePayments: Permission
}

/**
 * The organization as a way to pay names it: whom a check is made out to,
 * and where it is mailed.
 */
export type Payee = {
  /** The address a check is mailed to, one line each. */
  addressLines?: string[]
  name?: string
}

/**
 * The options of the payment plugin. Each processor is an adapter that
 * carries its own keys, which the app reads from wherever it keeps them.
 */
export type PaymentOptions = {
  /**
   * The permissions for staff work; allocating a payment also asks the
   * allocation target's own permission.
   */
  access: PaymentAccess
  /** The bank's side of the payments inbox: its export formats and its feed. */
  bank?: {
    /**
     * A feed of the organization's own bank account, read without a person,
     * such as `stripeBankFeed({ profile })`. None, and no feed is read.
     */
    feed?: BankFeed
    /**
     * The bank export formats the inbox reads, one profile per bank.
     * @default []
     */
    profiles?: readonly BankProfile[]
    /** With a feed, when its jobs run, as cron patterns with seconds first. */
    schedule?: {
      /**
       * When the reports the feed has not shown in time are flagged.
       * @default '0 45 14 * * *' (daily at 14:45, server time)
       */
      flagUnfound?: string
      /**
       * When the feed is read.
       * @default '0 7 * * * *' (hourly, at seven past)
       */
      read?: string
    }
    /**
     * With a feed, how many business days a reported Zelle payment waits for
     * the feed to show it before it is flagged as not found.
     * @default 3
     */
    unfoundAfterBusinessDays?: number
  }
  /**
   * The ISO 4217 code a payment or a member's report is recorded in when its
   * source names no currency.
   * @default 'usd'
   */
  currency?: string
  /**
   * Whether the plugin adds only what shapes the database: its collections,
   * the `stripeCustomerId` field and its tasks, of which the
   * bank feed's then find no feed. No route, endpoint, command or start-up
   * check, and a plugin that charges finds no processor. The
   * account hooks that delete a person's reports and payer pairings stay, or
   * deleting an account with a report fails.
   * @default false
   */
  disabled?: boolean
  /** A change to each of the plugin's collections; the slug stays. */
  overrides?: {
    /** A change to the `incoming-payments` collection, the payments inbox. */
    incomingPayments?: CollectionOverride
    /** A change to the `payer-pairings` collection. */
    payerPairings?: CollectionOverride
    /** A change to the `payment-reports` collection. */
    paymentReports?: CollectionOverride
  }
  /**
   * A function that reads who the organization is when the ways to pay are
   * worded, for a check row that names no payee or address. None, and only
   * what the row says is printed.
   */
  payee?: (payload: Payload, req?: PayloadRequest) => Promise<null | Payee>
  /** The app's collections the plugin links to. */
  slugMap?: {
    /**
     * The auth collection whose accounts pay and hold the processor's
     * customer.
     * @default 'users'
     */
    users?: CollectionSlug
  }
  /**
   * The payment processors, `[stripeAdapter({ secretKey, webhookSecret, … })]`,
   * each listed once. None, and nothing charges and the webhook route is not
   * mounted.
   * @default []
   */
  processors?: StripeAdapter[]
  /**
   * How to pay the organization outside the processor, in the order the
   * pages show them: one {@link PaymentInstructionRow} per method it takes,
   * such as a check's payee and where to mail it, a Zelle address, a PayPal
   * link, or bank details given on request or published.
   *
   * The plugin words the sentences around them in every language; `name`,
   * `where` and `note` are the organization's own words, a string or a
   * record by locale (`{ en: 'Bill pay', es: 'Pago de facturas' }`). A method
   * with no row is not offered; several `other` rows are allowed, and every
   * named method has at most one.
   *
   * Each row is checked at start-up, and a bank transfer's account numbers
   * are dropped unless `bankDetails` is `'published'`. They are options, not
   * admin settings, so that a change to where money is sent is a deploy and
   * is seen in review.
   * @default []
   */
  waysToPay?: PaymentInstructionRow[]
}

/** Every option with its default applied. */
export type ResolvedPaymentOptions = {
  access: PaymentAccess
  bank: {
    feed: BankFeed | undefined
    profiles: ReadonlyMap<string, BankProfile>
    schedule: { flagUnfound: string; read: string }
    unfoundAfterBusinessDays: number
  }
  currency: string
  overrides: NonNullable<PaymentOptions['overrides']>
  payee: PaymentOptions['payee']
  processors: readonly StripeAdapter[]
  slugMap: { users: CollectionSlug }
  /**
   * The rows as checked, account numbers dropped where they are not
   * published.
   */
  waysToPay: readonly PaymentInstructionRow[]
}

const resolveBusinessDays = (days: number | undefined): number => {
  if (days === undefined) return 3
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(
      `payment: bank.unfoundAfterBusinessDays must be a whole number of days, 1 or more, not ${days}.`,
    )
  }
  return days
}

/** Returns the processors as listed; throws at start-up on one listed twice. */
const resolveProcessors = (
  listed: readonly StripeAdapter[] = [],
): readonly StripeAdapter[] => {
  const names = new Set<string>()
  for (const { name } of listed) {
    if (names.has(name)) {
      throw new Error(
        `payment: processors lists ${name} more than once. List each processor once.`,
      )
    }
    names.add(name)
  }
  return listed
}

/**
 * Returns the cron pattern, or the default, once croner reads it; throws at
 * start-up naming the option, rather than at the first run.
 */
const resolveSchedule = (
  name: string,
  pattern: string | undefined,
  fallback: string,
): string => {
  const read = pattern ?? fallback
  try {
    new Cron(read, { paused: true }).stop()
  } catch (error) {
    throw new Error(
      `payment: bank.schedule.${name} is not a cron pattern croner reads (${read}): ${(error as Error).message}`,
    )
  }
  return read
}

/**
 * Returns the options as the plugin uses them, each with its default. A
 * translated text must be given in `defaultLocale`, the app's default locale.
 */
export const resolvePaymentOptions = (
  options: PaymentOptions,
  defaultLocale = 'en',
): ResolvedPaymentOptions => ({
  access: options.access,
  bank: {
    feed: options.bank?.feed,
    profiles: new Map(
      (options.bank?.profiles ?? []).map((profile) => [profile.key, profile]),
    ),
    schedule: {
      flagUnfound: resolveSchedule(
        'flagUnfound',
        options.bank?.schedule?.flagUnfound,
        '0 45 14 * * *',
      ),
      read: resolveSchedule(
        'read',
        options.bank?.schedule?.read,
        '0 7 * * * *',
      ),
    },
    unfoundAfterBusinessDays: resolveBusinessDays(
      options.bank?.unfoundAfterBusinessDays,
    ),
  },
  currency: resolveCurrencyCode('payment', options.currency),
  overrides: options.overrides ?? {},
  payee: options.payee,
  processors: resolveProcessors(options.processors),
  slugMap: { users: options.slugMap?.users ?? 'users' },
  waysToPay: resolveWaysToPay(options.waysToPay, defaultLocale),
})

const KEY = 'pravaha.payment'

/** The resolved options, kept on the config and never on a process global. */
export const paymentOptionsStore = defineOptionsStore<ResolvedPaymentOptions>(
  KEY,
  // Where the plugin is not installed, nobody does its staff work.
  () =>
    resolvePaymentOptions({
      access: {
        managePaymentInstructions: () => false,
        reconcilePayments: () => false,
      },
    }),
)

/**
 * Returns the plugin's options as it resolved them, or the defaults where it
 * has not run.
 */
export const getPaymentOptions = paymentOptionsStore.read
