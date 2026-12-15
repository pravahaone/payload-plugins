import { existsSync } from 'node:fs'
import path from 'node:path'

import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  defineOptionsStore,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

import { resolveCurrencyCode } from '@pravahaone/payload-payment/lib'
import type { LocalizedLabel } from '@pravahaone/shared'

import {
  DEFAULT_PROCESSING_FEE_RATES,
  type ProcessingFeeRates,
} from './lib/processing-fee'
import {
  resolvePaypalByLocation,
  resolveWaysToDonate,
  type PaypalByLocationRow,
  type WayToDonateRow,
} from './lib/ways-to-donate'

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
 * The legal entity that issues receipts in an app without the location
 * plugin, with the fields of the location plugin's `legal-entities`. Where
 * the app has the location plugin, a receipt is issued by the legal entity of
 * the donation's location, and this option is refused at start-up.
 */
export type DonationIssuer = {
  /**
   * What the receipt says of goods or services given in return. Left out, a
   * `'us-501c3'` issuer prints the plugin's sentence.
   */
  acknowledgment?: string
  taxId?: string
  legalName: string
  mailingAddress?: {
    country?: string
    extendedAddress?: string
    locality?: string
    postalCode?: string
    region?: string
    streetAddress?: string
  }
  religiousBenefitsOnly?: boolean
  signatoryName?: string
  signatoryTitle?: string
  /**
   * The absolute path of the signature image a letter's stamp carries, such
   * as `path.resolve(dirname, 'signature.png')`.
   */
  signature?: string
  /**
   * The issuer's tax status in its own words. Left out, a `'us-501c3'`
   * issuer prints the plugin's sentence.
   */
  taxStatement?: string
  taxStatus?: 'other' | 'us-501c3'
}

/**
 * The donation plugin's options, set in the app's config; none is read from
 * the environment. The plugin needs the payment plugin, which holds the card
 * processor.
 */
export type DonationOptions = {
  /**
   * The permissions for staff work. A donor reads their own donations
   * whatever they answer.
   */
  access: DonationAccess
  /**
   * The path of the account page that lists a member's donations.
   * @default '/account/donations'
   */
  accountPath?: string
  captcha?: {
    /**
     * The app's captcha check on a signed-out visitor's checkout, before the
     * checkout is opened. It takes the token the page sent and the action the
     * token was issued for (`'give'`), and refuses with `ok: false`. Without
     * it, no checkout is checked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * The ISO 4217 code, in either case, that the donate form asks in, a new
   * donation takes by default, and a charge is read in when Stripe names no
   * currency. A charge in another currency is recorded in that currency.
   * @default 'usd'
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
     * The path of the app's SVG logo, rasterized for the letterhead.
     * @default `public/logo-light.svg` under the working directory
     */
    logo?: string
    /**
     * The app's own typefaces, for a name or an address the built-in
     * Helvetica cannot draw (it has Latin-1 only): each a family and the URL
     * of its TTF or WOFF file, which the donor's browser fetches. The letter
     * draws each character in the first family that has it, then Helvetica.
     * @default []
     */
    fonts?: { family: string; src: string }[]
  }
  /** Who the plugin emails about payments. */
  notify: {
    /**
     * Who is emailed when a payment fails or is disputed: a one-time
     * donation's bank debit that fails after checkout, a recurring donation's
     * charge that fails on its invoice's first attempt, and a dispute when it
     * opens and when it closes. Required; return an empty list to tell nobody.
     */
    failedPayments: Recipients
  }
  /** A change to each of the plugin's collections; the slug stays. */
  overrides?: {
    donations?: CollectionOverride
    recurringDonations?: CollectionOverride
  }
  /**
   * A location's own PayPal link, shown on the donate page in place of the
   * PayPal row's link of the payment plugin's `waysToPay` when a donor
   * donates to that location. The location is named by its slug, since a
   * config cannot hold a document's id; a slug no location has is logged
   * once, when the list is first read, and its row is skipped. Refused at
   * start-up where the app has no location plugin.
   * @default []
   */
  paypalByLocation?: PaypalByLocationRow[]
  /**
   * The amounts the donate page offers, in whole units of `currency`
   * (`[500, 1000]` is ₹500 and ₹1,000). Set them for the app's currency, at
   * or above Stripe's least charge in it; the default suits few currencies.
   * @default [25, 50, 100, 250]
   */
  presetAmounts?: number[]
  /**
   * The processor's fee a donor may add to their donation, in a box the
   * donate page shows unticked; `false` does not offer it. What they add is
   * part of the donation and of its receipt. Give the rates your Stripe
   * account shows, such as its nonprofit rate once it is granted. A value
   * out of range stops the app at start-up.
   *
   * The fee covers these rates only: a card that costs more, such as one
   * issued in another country, leaves the difference with the organization.
   */
  processingFee?:
    | false
    | {
        /**
         * The amount added to each charge, a whole number in the smallest
         * unit of `currency`.
         * @default 30
         */
        fixed?: number
        /**
         * The percentage of the whole charge, from 0 to 20.
         * @default 2.9
         */
        percent?: number
        /**
         * The percentage Stripe Billing adds to a monthly charge, from 0 to 20.
         * @default 0.7
         */
        recurringPercent?: number
      }
  /** Who issues the receipts where the app has no location plugin. */
  receipt?: { issuer?: DonationIssuer }
  /** The app's collections the plugin links to. */
  slugMap?: {
    /**
     * The auth collection whose accounts donate and enter donations.
     * @default 'users'
     */
    users?: CollectionSlug
  }
  /**
   * The ways to donate that are not ways to pay, shown on the donate page
   * after the payment plugin's `waysToPay` that are offered for donations.
   * Each row is a {@link WayToDonateRow}, checked at start-up. They are
   * options, not admin settings, so that a change to where a donation goes
   * is a deploy and is seen in review.
   * @default []
   */
  waysToDonate?: WayToDonateRow[]
  /**
   * A few words of the organization's own above the ways to donate, a
   * string or a record by locale.
   */
  waysToDonateIntroduction?: LocalizedLabel
}

/** Every option with its default applied. */
export type ResolvedDonationOptions = {
  access: DonationAccess
  accountPath: string
  captcha: { verify: NonNullable<DonationOptions['captcha']>['verify'] }
  currency: string
  /** `receipt.issuer`, or none. */
  issuer: DonationIssuer | null
  letter: { fonts: { family: string; src: string }[]; logo: string }
  notify: { failedPayments: Recipients }
  overrides: NonNullable<DonationOptions['overrides']>
  /** `paypalByLocation`, each row checked. */
  paypalByLocation: readonly PaypalByLocationRow[]
  /**
   * Whether the app has the location plugin's `locations`; a donation is
   * then for a location.
   */
  places: boolean
  /** The donate page's amounts, in whole units of `currency`. */
  presetAmounts: number[]
  /** The rates a donor may cover the fee at; `null` where it is not offered. */
  processingFee: null | ProcessingFeeRates
  slugMap: { users: CollectionSlug }
  /** `waysToDonate`, each row checked. */
  waysToDonate: readonly WayToDonateRow[]
  /** `waysToDonateIntroduction`, or none. */
  waysToDonateIntroduction: LocalizedLabel | null
}

/** The default `accountPath`. */
export const DEFAULT_ACCOUNT_PATH = '/account/donations'

/** The donate page's default amounts, in whole units of the currency. */
const DEFAULT_PRESET_AMOUNTS = [25, 50, 100, 250]

const resolvePresetAmounts = (amounts: number[] | undefined): number[] => {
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

/**
 * Returns a fee percentage, or its default where it is left out; throws
 * outside 0 to 20.
 */
const resolvePercent = (
  name: 'percent' | 'recurringPercent',
  value: number | undefined,
): number => {
  if (value === undefined) return DEFAULT_PROCESSING_FEE_RATES[name]
  if (!Number.isFinite(value) || value < 0 || value > 20) {
    throw new Error(
      `donation: \`processingFee.${name}\` must be a percent from 0 to 20, not ${value}.`,
    )
  }
  return value
}

/** Returns `letter.fonts`; throws for a font without a family or a file. */
const resolveLetterFonts = (
  fonts: NonNullable<DonationOptions['letter']>['fonts'],
): { family: string; src: string }[] =>
  (fonts ?? []).map((font, index) => {
    if (!font.family?.trim() || !font.src?.trim())
      throw new Error(
        `donation: \`letter.fonts[${index}]\` needs a family and a file (\`src\`).`,
      )
    return { family: font.family, src: font.src }
  })

/**
 * Returns `processingFee` as the plugin uses it: `null` when it is `false`,
 * else each rate checked, with its default where it is left out.
 */
const resolveProcessingFee = (
  fee: DonationOptions['processingFee'],
): null | ProcessingFeeRates => {
  if (fee === false) return null
  const fixed = fee?.fixed ?? DEFAULT_PROCESSING_FEE_RATES.fixed
  if (!Number.isInteger(fixed) || fixed < 0) {
    throw new Error(
      `donation: \`processingFee.fixed\` must be a whole amount of 0 or more in the currency's smallest unit, not ${fixed}.`,
    )
  }
  return {
    fixed,
    percent: resolvePercent('percent', fee?.percent),
    recurringPercent: resolvePercent('recurringPercent', fee?.recurringPercent),
  }
}

const resolveIssuer = (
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
  currency: resolveCurrencyCode('donation', options.currency),
  issuer: resolveIssuer(options.receipt?.issuer),
  letter: {
    fonts: resolveLetterFonts(options.letter?.fonts),
    logo:
      options.letter?.logo ??
      path.join(process.cwd(), 'public', 'logo-light.svg'),
  },
  notify: options.notify ?? { failedPayments: () => [] },
  overrides: options.overrides ?? {},
  paypalByLocation: resolvePaypalByLocation(options.paypalByLocation),
  // The plugin function sets this from the app's collections.
  places: true,
  presetAmounts: resolvePresetAmounts(options.presetAmounts),
  processingFee: resolveProcessingFee(options.processingFee),
  slugMap: { users: options.slugMap?.users ?? 'users' },
  waysToDonate: resolveWaysToDonate(options.waysToDonate),
  waysToDonateIntroduction: options.waysToDonateIntroduction ?? null,
})

const KEY = 'pravaha.donation'

/** The resolved options, kept on the config and never on a process global. */
export const donationOptionsStore = defineOptionsStore<ResolvedDonationOptions>(
  KEY,
  // Where the plugin is not installed, every permission answers false.
  () =>
    resolveDonationOptions({
      access: { manageDonations: () => false, readDonations: () => false },
    }),
)

/**
 * Returns the plugin's resolved options, or the defaults where it has not
 * run.
 */
export const getDonationOptions = donationOptionsStore.read
