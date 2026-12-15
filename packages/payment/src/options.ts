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
import { currencyCodeOf } from './lib/currencies'
import type { StripeAdapter } from './stripe/adapter'

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who links the organization's bank account and reconciles payments: required, as ecommerce's staff access is. */
export type PaymentAccess = {
  /**
   * Links the organization's own bank account to the bank feed. Where money
   * is sent is the `waysToPay` option, which no permission changes.
   */
  managePaymentInstructions: Permission
  /** Reconciles the payments inbox: reads what arrived, imports a bank export, sets a row aside, pairs payers. */
  reconcilePayments: Permission
}

/** Who the organization is on a way to pay: whom a check is made out to, and where it is mailed. */
export type Payee = {
  /** The address a check is mailed to, one line each. */
  addressLines?: string[]
  name?: string
}

/**
 * The plugin's options, set by the site: each processor
 * is an adapter carrying its own keys, which a site builds from wherever it
 * keeps them.
 */
export type PaymentOptions = {
  /** Who does the money's staff work; allocating a payment also asks the target's module. */
  access: PaymentAccess
  /**
   * The bank's side of the inbox: the export formats
   * it reads, none by default (a site passes a profile of its own
   * bank's), and a feed of the site's own account read
   * without a person, `stripeBankFeed({ profile })`, off by default. With
   * a feed: how many business days a reported Zelle waits for it before
   * it is flagged (3), and when the feed is read (hourly, at seven past)
   * and the unfound reports are flagged (daily, 14:45 UTC), as Payload's
   * job schedules write a time, seconds first.
   */
  bank?: {
    feed?: BankFeed
    profiles?: readonly BankProfile[]
    schedule?: { flagUnfound?: string; read?: string }
    unfoundAfterBusinessDays?: number
  }
  /** The currency a payment or a member's report is recorded in when its source names none, a three-letter code. Default `usd`. */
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
  /** The plugin's collections as the site would have them, slug aside. */
  overrides?: {
    incomingPayments?: CollectionOverride
    payerPairings?: CollectionOverride
    paymentReports?: CollectionOverride
  }
  /**
   * Reads who the organization is when the ways to pay are worded, for a
   * check row that names no payee or address; none, and only what the row
   * says is printed.
   */
  payee?: (payload: Payload, req?: PayloadRequest) => Promise<null | Payee>
  /** The accounts that pay and hold the processor's customer. */
  slugs?: { users?: CollectionSlug }
  /**
   * The payment processors, `[stripeAdapter({ secretKey, webhookSecret, … })]`,
   * each listed once; none, and nothing charges and the webhook route is
   * not mounted.
   */
  processors?: StripeAdapter[]
  /**
   * How to pay the organization outside the processor, in the order the
   * pages show them: one row per method it takes, with the fields that are
   * true of it, a check's payee and where to mail it, a Zelle address, a
   * PayPal link, bank details given on request or published. The plugin
   * words the sentences round them in every language; `name`, `where` and
   * `note` are the organization's own words, a string or a record by
   * locale (`{ en: 'Bill pay', es: 'Pago de facturas' }`). A method with no
   * row is not offered; several `other` rows are allowed, every named
   * method has at most one. Where money is sent is changed by a deploy and
   * seen in review, never typed into the panel. Each row is checked at
   * start-up, and a bank transfer's account numbers are dropped unless
   * `bankDetails` is `published`.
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
  slugs: { users: CollectionSlug }
  /** The rows as checked, account numbers dropped where they are not published. */
  waysToPay: readonly PaymentInstructionRow[]
}

const businessDaysOf = (days: number | undefined): number => {
  if (days === undefined) return 3
  if (!Number.isInteger(days) || days < 1) {
    throw new Error(
      `payment: bank.unfoundAfterBusinessDays must be a whole number of days, 1 or more, not ${days}.`,
    )
  }
  return days
}

/** The processors as listed; one listed twice is refused at boot. */
const processorsOf = (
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
const scheduleOf = (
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
      flagUnfound: scheduleOf(
        'flagUnfound',
        options.bank?.schedule?.flagUnfound,
        '0 45 14 * * *',
      ),
      read: scheduleOf('read', options.bank?.schedule?.read, '0 7 * * * *'),
    },
    unfoundAfterBusinessDays: businessDaysOf(
      options.bank?.unfoundAfterBusinessDays,
    ),
  },
  currency: currencyCodeOf('payment', options.currency),
  overrides: options.overrides ?? {},
  payee: options.payee,
  processors: processorsOf(options.processors),
  slugs: { users: options.slugs?.users ?? 'users' },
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
export const paymentOptions = paymentOptionsStore.read
