import { existsSync } from 'node:fs'
import path from 'node:path'

import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  defineOptionsStore,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

import { currencyCodeOf } from '@pravahaone/payload-payment/lib'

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
   * An ISO 4217 code, in either case: what the donate form asks in, a new
   * row's default, and what a charge is read in where Stripe names no
   * currency. A charge in another currency is recorded in that currency.
   * Default `usd`.
   */
  currency?: string
  /**
   * Whether the plugin adds only its collections and fields, so the database
   * schema stays the same, and none of its endpoints, Stripe events,
   * receipts, payments inbox targets or hooks on the app's collections.
   * @default false
   */
  disabled?: boolean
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
  /**
   * The amounts the donate page offers to choose from, in whole units of
   * `currency` (`[500, 1000]` is ₹500 and ₹1,000). Default
   * `[25, 50, 100, 250]`, which suits few currencies: set them for the
   * site's own, at or above Stripe's least charge in it.
   */
  presetAmounts?: number[]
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
  currency: string
  /** `receipt.issuer`, or none. */
  issuer: DonationIssuer | null
  letter: { logo: string }
  notify: { failedPayments: Recipients }
  overrides: NonNullable<DonationOptions['overrides']>
  /** Whether the site has the location plugin's `locations`, which a donation is then for. */
  places: boolean
  /** The donate page's amounts, in whole units of `currency`. */
  presetAmounts: number[]
  slugs: { users: CollectionSlug }
}

/** The default `accountPath`. */
export const DEFAULT_ACCOUNT_PATH = '/account/donations'

/** The donate page's default amounts, in whole units of the currency. */
const DEFAULT_PRESET_AMOUNTS = [25, 50, 100, 250]

const presetAmountsOf = (amounts: number[] | undefined): number[] => {
  if (amounts === undefined) return DEFAULT_PRESET_AMOUNTS
  if (
    amounts.length === 0 ||
    !amounts.every((amount) => Number.isInteger(amount) && amount >= 1)
  ) {
    throw new Error(
      `donation: \`presetAmounts\` must be one or more whole amounts of 1 or more, in whole units of the currency, not [${amounts.join(', ')}].`,
    )
  }
  return amounts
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
  currency: currencyCodeOf('donation', options.currency),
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
  presetAmounts: presetAmountsOf(options.presetAmounts),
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
