import { definePlugin, type CollectionConfig } from 'payload'

import {
  PAYMENT_INSTRUCTIONS_SLUG,
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerGiftRecorder,
  registerRefunds,
} from '@pravahaone/payload-payment'
import { registerStripeWebhooks } from '@pravahaone/payload-payment/stripe'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
  requireRecipients,
  staffOnlyAuthorship,
  warnWithoutTransactions,
  withOverride,
} from '@pravahaone/shared/payload'

import { refuseWhileItReceiptsDonations } from './collections/donation-receipt'
import { donations } from './collections/donations'
import {
  recurringDonations,
  refuseClosingWithRecurringDonation,
  refuseDeletingWithRecurringDonation,
} from './collections/recurring-donations'
import { donationLetterEndpoints } from './endpoints/letter'
import { logoEndpoint } from './endpoints/logo'
import { donationVerifyEndpoint } from './endpoints/verify'
import { givingFields } from './globals/giving'
import { DONATION_SEGMENT } from './lib/routes'
import {
  DEFAULT_ACCOUNT_PATH,
  donationOptionsStore,
  resolveDonationOptions,
  type DonationOptions,
} from './options'
import { DONATION_PERMISSIONS } from './roles'
import { recordCounterGift } from './server/counter-gift'
import { donationsTarget } from './server/inbox-target'
import { readMainLocation } from './server/places'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from './slugs'
import { donationRefunds } from './stripe/refunds'
import { donationStripeWebhooks } from './stripe/webhooks'
import { translations } from './translations'

/** The slug the plugin registers under; a site finds it in `plugins`. */
export const DONATION_PLUGIN_SLUG = '@pravahaone/payload-donation'

declare module 'payload' {
  interface RegisteredPlugins {
    [DONATION_PLUGIN_SLUG]: DonationOptions
  }
}

/** The site paths the module's pages occupy with the default `accountPath`; the app mounts a page at each. */
export const DONATION_PATHS = [
  `/${DONATION_SEGMENT}/donate`,
  `/${DONATION_SEGMENT}/verify/*`,
  DEFAULT_ACCOUNT_PATH,
] as const

/**
 * Donations as a Payload plugin in the first-party shape. The
 * ledger is `donations`, one row per donation whatever the rail;
 * `recurring-donations` is the pointer to a recurring donation's processor
 * state. Card and recurring donations run through Stripe Checkout and
 * arrive by webhook; every other rail is a staff-entered row. Receipts go
 * out on the email kit; the receipt and annual-letter PDFs are rendered in
 * the donor's browser from signed data this plugin serves, and carry a
 * code the public verification page checks.
 *
 * The processor, the payments inbox and the ways to pay are the payment
 * plugin's: the Stripe adapter, the account's one Stripe customer, the one
 * webhook route every module's handlers share, the inbox a donation is
 * confirmed from and the global the ways to give are added to, so the plugin requires `paymentPlugin` among the plugins and
 * says so at boot. It runs after the location plugin
 * (`PLUGIN_ORDER.onPlaces`), an optional peer: where the site has it, a
 * donation is for a location, whose legal entity its receipt prints; where not, the receipt prints the site's `receipt.issuer`.
 */
export const donationPlugin = definePlugin<DonationOptions>({
  slug: DONATION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onPlaces,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    if (!plugins[PAYMENT_PLUGIN_SLUG]) {
      throw new Error(
        'donation: the plugin needs `paymentPlugin` among the plugins, which holds the card processor: its adapter, the account’s customer and the webhook route, the payments inbox and the ways to pay.',
      )
    }
    requirePermissions('donation', DONATION_PERMISSIONS, options.access)
    requireRecipients('donation', ['failedPayments'], options.notify)
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    if (places && options.receipt?.issuer) {
      throw new Error(
        `donation: a receipt is issued by the legal entity of its donation's location where the app has "${LOCATIONS_SLUG}"; leave \`receipt.issuer\` out.`,
      )
    }
    const resolved = { ...resolveDonationOptions(options), places }
    donationOptionsStore.remember(payloadConfig, resolved)
    mergeTranslations(payloadConfig, translations)

    // The endpoints take a card payment, open the billing portal and send a
    // receipt; a disabled plugin's collections only hold their rows.
    const inert = (collection: CollectionConfig): CollectionConfig =>
      options.disabled ? { ...collection, endpoints: [] } : collection
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      staffOnlyAuthorship(
        await withOverride(
          'donation',
          inert(donations(resolved)),
          resolved.overrides.donations,
        ),
      ),
      staffOnlyAuthorship(
        await withOverride(
          'donation',
          inert(recurringDonations(resolved)),
          resolved.overrides.recurringDonations,
        ),
      ),
    ]
    if (
      places &&
      !payloadConfig.collections.some(
        ({ slug }) => slug === LEGAL_ENTITIES_SLUG,
      )
    ) {
      throw new Error(
        `donation: no collection with slug "${LEGAL_ENTITIES_SLUG}" beside "${LOCATIONS_SLUG}"; list the plugin that adds it before this one.`,
      )
    }
    if (
      !payloadConfig.globals?.some(
        ({ slug }) => slug === PAYMENT_INSTRUCTIONS_SLUG,
      )
    ) {
      throw new Error(
        `donation: no global with slug "${PAYMENT_INSTRUCTIONS_SLUG}"; list the plugin that adds it before this one.`,
      )
    }
    // The ways to give that are not ways to pay (a few words of the
    // organization's own, and a PayPal link by location) are kept with the
    // payment plugin's ways to pay, so one place says where money is sent.
    payloadConfig.globals = payloadConfig.globals.map((global) =>
      global.slug === PAYMENT_INSTRUCTIONS_SLUG
        ? { ...global, fields: [...global.fields, ...givingFields(places)] }
        : global,
    )

    // A disabled plugin keeps its collections and fields, so the database
    // schema stays the same for migrations, and adds none of what follows.
    if (options.disabled) return payloadConfig

    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'donation')
    }
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      ...donationLetterEndpoints,
      donationVerifyEndpoint,
      logoEndpoint(resolved.letter.logo),
    ]
    // A legal entity is the location module's; that a donation may name one
    // as its receipter is this module's to guard.
    payloadConfig.collections = payloadConfig.collections.map((collection) =>
      collection.slug === LEGAL_ENTITIES_SLUG
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                refuseWhileItReceiptsDonations,
              ],
            },
          }
        : collection,
    )
    // An account is the site's; that it is not closed while its recurring
    // donation runs is this module's to guard.
    payloadConfig.collections = payloadConfig.collections.map((collection) =>
      collection.slug === resolved.slugs.users
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                refuseClosingWithRecurringDonation,
              ],
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                refuseDeletingWithRecurringDonation,
              ],
            },
          }
        : collection,
    )
    // The payment plugin's, in any site: the processor's events on its
    // route, refunds and disputes, a donation as a target of its inbox, and
    // a gift given in person.
    registerStripeWebhooks(payloadConfig, 'donation', donationStripeWebhooks)
    registerRefunds(payloadConfig, donationRefunds)
    registerAllocationTargets(payloadConfig, [donationsTarget])
    registerGiftRecorder(payloadConfig, recordCounterGift)

    // Where the site has locations, a donation needs one, and one with none
    // assigned takes the main one: a site with no location cannot record a
    // donation, the card processor's included. Said at boot, not at the
    // first donation.
    if (!places) return payloadConfig
    const onInit = payloadConfig.onInit
    payloadConfig.onInit = async (payload) => {
      await onInit?.(payload)
      // A failed read never stops start-up: before the first migration there
      // is no table.
      const main = await readMainLocation(payload).catch(() => undefined)
      if (main === null) {
        payload.logger.warn(
          'donation: there is no location yet, so no donation can be recorded. Create one; the first is the main location.',
        )
      }
    }

    return payloadConfig
  },
})
