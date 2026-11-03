import { existsSync } from 'node:fs'
import path from 'node:path'

import type {
  CollectionConfig,
  CollectionSlug,
  Payload,
  PayloadRequest,
} from 'payload'

import { defineOptionsStore } from '@pravahaone/shared/payload'

import {
  DONATION_CURRENCIES,
  isDonationCurrency,
  type DonationCurrency,
} from './lib/currency'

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
      `donation: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** A function that returns the email addresses to tell, called each time. */
export type Recipients = (args: {
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/** The permissions that decide who manages and who reads donations. */
export type DonationAccess = {
  /**
   * Whether the person may enter, correct and delete donations, and send
   * their receipts.
   */
  manageDonations: Permission
  /**
   * Whether the person may read every donation and recurring donation, not
   * only their own.
   */
  readDonations: Permission
}

/**
 * Who issues the receipts in a site without the location plugin: a legal entity's particulars, as that plugin's
 * `legal-entities` keeps them. With it, a donation's receipt is issued by
 * its location's entity, and this is refused at boot.
 */
export type DonationIssuer = {
  /** Goods or services given in return; none, for a 501(c)(3), its sentence. */
  acknowledgment?: string
  taxId?: string
  legalName: string
  mailingAddress?: {
    city?: string
    country?: string
    extendedAddress?: string
    postalCode?: string
    state?: string
    streetAddress?: string
  }
  religiousBenefitsOnly?: boolean
  signatoryName?: string
  signatoryTitle?: string
  /** The signature a letter's stamp carries: an image file on disk, by its absolute path (`path.resolve(dirname, …)`). */
  signature?: string
  /** Its tax status in its words; none, for a 501(c)(3), the plugin's. */
  taxStatement?: string
  taxStatus?: 'other' | 'us-501c3'
}

/**
 * The plugin's options, set by the site and never read from the environment. The processor is `@pravahaone/payload-payment`'s, which it requires.
 */
export type DonationOptions = {
  /** Who does the ledger's work; a donor reads their own rows whatever it says. */
  access: DonationAccess
  /** The account page listing a member's donations. Default `/account/donations`. */
  accountPath?: string
  captcha?: {
    /**
     * The site's captcha check on a visitor's checkout before it is opened:
     * the token the page sent and the action it was minted for, which
     * refuses with `ok: false`. None leaves the form unchecked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * One of `usd`, `eur`, `gbp` and `cad`, in either case: what the give form
   * asks in, a new row's default, and what a charge is read in where Stripe
   * names no currency. A charge in a currency outside the four is raised in
   * the payments inbox, never recorded. Default `usd`.
   */
  currency?: string
  /** The annual letter and the receipt PDF. */
  letter?: {
    /**
     * The site's SVG logo on disk, rasterized for the letterhead. Default
     * `public/logo-light.svg` under the working directory.
     */
    logo?: string
  }
  /** Who is told, by address, of a payment that failed or was disputed: a gift's after its checkout (a bank debit returned), to see to its line in the payments inbox, a recurring donation's charge, on its invoice's first attempt, and a gift's dispute by the donor's bank, when it opens and when it settles. Required: a site that wants nobody told answers an empty list. */
  notify: { failedPayments: Recipients }
  /** The plugin's collections as the site would have them, slug aside. */
  overrides?: {
    donations?: CollectionOverride
    recurringDonations?: CollectionOverride
  }
  /** Who issues the receipts where the site has no location plugin. */
  receipt?: { issuer?: DonationIssuer }
  /** The site's auth collection, whose accounts donate and enter rows. */
  slugs?: { users?: CollectionSlug }
}

/** Every option with its default applied. */
export type ResolvedDonationOptions = {
  access: DonationAccess
  accountPath: string
  captcha: { verify: NonNullable<DonationOptions['captcha']>['verify'] }
  currency: DonationCurrency
  /** `receipt.issuer`, or none. */
  issuer: DonationIssuer | null
  letter: { logo: string }
  notify: { failedPayments: Recipients }
  overrides: NonNullable<DonationOptions['overrides']>
  /** Whether the site has the location plugin's `locations`, which a donation is then for. */
  places: boolean
  slugs: { users: CollectionSlug }
}

/** The default `accountPath`. */
export const DEFAULT_ACCOUNT_PATH = '/account/donations'

const currencyOf = (code: string | undefined): DonationCurrency => {
  if (code === undefined) return 'usd'
  const lowered = code.trim().toLowerCase()
  if (!isDonationCurrency(lowered)) {
    throw new Error(
      `donation: currency must be one of ${DONATION_CURRENCIES.join(', ')}, not ${code}.`,
    )
  }
  return lowered
}

const issuerOf = (
  issuer: DonationIssuer | undefined,
): DonationIssuer | null => {
  if (!issuer) return null
  if (!issuer.legalName?.trim()) {
    throw new Error(
      'donation: `receipt.issuer` needs the `legalName` its receipts print.',
    )
  }
  // Relative, it would be read against whatever directory a process starts
  // in, which a build and a serverless function do not share.
  if (issuer.signature && !path.isAbsolute(issuer.signature)) {
    throw new Error(
      `donation: \`receipt.issuer.signature\` is ${issuer.signature}; give it as an absolute path, such as path.resolve(dirname, '${issuer.signature}').`,
    )
  }
  if (issuer.signature && !existsSync(issuer.signature)) {
    throw new Error(
      `donation: \`receipt.issuer.signature\` names ${issuer.signature}, which does not exist.`,
    )
  }
  return issuer
}

/**
 * Returns the options as the plugin uses them, each with its default; throws
 * on a bad value.
 */
export const resolveDonationOptions = (
  // The plugin function requires `notify`; where it has not run, nobody is
  // told.
  options: Omit<DonationOptions, 'notify'> &
    Partial<Pick<DonationOptions, 'notify'>>,
): ResolvedDonationOptions => ({
  access: options.access,
  accountPath: options.accountPath ?? DEFAULT_ACCOUNT_PATH,
  captcha: { verify: options.captcha?.verify },
  currency: currencyOf(options.currency),
  issuer: issuerOf(options.receipt?.issuer),
  letter: {
    logo:
      options.letter?.logo ??
      path.join(process.cwd(), 'public', 'logo-light.svg'),
  },
  notify: options.notify ?? { failedPayments: () => [] },
  overrides: options.overrides ?? {},
  // The plugin reads this off the site's collections.
  places: true,
  slugs: { users: options.slugs?.users ?? 'users' },
})

const KEY = 'pravaha.donation'

/** The resolved options, kept on the config and never on a process global. */
export const donationOptionsStore = defineOptionsStore<ResolvedDonationOptions>(
  KEY,
  // Where the plugin is not installed, nobody does its staff work.
  () =>
    resolveDonationOptions({
      access: { manageDonations: () => false, readDonations: () => false },
    }),
)

/** The plugin's options as it resolved them; the defaults where it has not run. */
export const donationOptions = donationOptionsStore.read
