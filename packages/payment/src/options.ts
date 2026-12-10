import { Cron } from 'croner'

import type {
  CollectionConfig,
  CollectionSlug,
  Payload,
  PayloadRequest,
} from 'payload'

import { defineOptionsStore } from '@pravahaone/shared/payload'

import type { BankFeed } from './feed/types'
import type { BankProfile } from './lib/bank-csv'
import { CURRENCY_CODES } from './lib/currencies'
import type { StripeAdapter } from './stripe/adapter'

/** A site's override, as Payload's ecommerce plugin takes one; the slug stays. */
export type CollectionOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig | Promise<CollectionConfig>

/** `defaultCollection` as the site's override returns it; a renamed one is refused. */
export const withOverride = async (
  defaultCollection: CollectionConfig,
  override: CollectionOverride | undefined,
): Promise<CollectionConfig> => {
  const collection = override
    ? await override({ defaultCollection })
    : defaultCollection
  if (collection.slug !== defaultCollection.slug) {
    throw new Error(
      `payment: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who manages payment instructions and reconciles payments: required, as ecommerce's staff access is. */
export type PaymentAccess = {
  /** Says where money is sent outside the card processor, and links the organization's bank account. */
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
 * The plugin's options, set by the site: the processor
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
  /** The accounts that pay and hold the processor's customer, and the uploads a Zelle code's image is. */
  slugs?: { media?: CollectionSlug; users?: CollectionSlug }
  /**
   * The card processor, `stripeAdapter({ secretKey, webhookSecret, … })`;
   * absent, nothing charges and the webhook route is not mounted.
   */
  stripe?: StripeAdapter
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
  slugs: { media: CollectionSlug; users: CollectionSlug }
  stripe: StripeAdapter | undefined
}

const currencyCodeOf = (code: string | undefined): string => {
  if (code === undefined) return 'usd'
  const lowered = code.trim().toLowerCase()
  if (!(CURRENCY_CODES as readonly string[]).includes(lowered)) {
    throw new Error(
      `payment: currency must be an ISO 4217 currency code such as usd, not ${code}.`,
    )
  }
  return lowered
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

/** The options as the plugin uses them: each with its default. */
export const resolvePaymentOptions = (
  options: PaymentOptions,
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
  currency: currencyCodeOf(options.currency),
  overrides: options.overrides ?? {},
  payee: options.payee,
  slugs: {
    media: options.slugs?.media ?? ('media' as CollectionSlug),
    users: options.slugs?.users ?? 'users',
  },
  stripe: options.stripe,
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
