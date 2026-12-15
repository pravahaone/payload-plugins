import { definePlugin, type CollectionConfig } from 'payload'

import {
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerDonationRecorder,
  registerRefunds,
} from '@pravahaone/payload-payment'
import { registerStripeWebhooks } from '@pravahaone/payload-payment/stripe'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertPermissionsGiven,
  assertRecipientsGiven,
  restrictAuthorshipToStaff,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import { createDonationsCollection } from './collections/create-donations-collection'
import {
  createRecurringDonationsCollection,
  assertNoRecurringDonationOnClose,
  assertNoRecurringDonationOnDelete,
} from './collections/create-recurring-donations-collection'
import { assertNoReceiptedDonations } from './collections/donation-receipt'
import { donationLetterEndpoints } from './endpoints/letter'
import { createLogoEndpoint } from './endpoints/logo'
import { donationVerifyEndpoint } from './endpoints/verify'
import { DONATION_SEGMENT } from './lib/routes'
import {
  DEFAULT_ACCOUNT_PATH,
  donationOptionsStore,
  resolveDonationOptions,
  type DonationOptions,
} from './options'
import { DONATION_PERMISSIONS } from './roles'
import { recordCounterDonation } from './server/counter-donation'
import { donationsTarget } from './server/inbox-target'
import { getMainLocation } from './server/locations'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from './slugs'
import { donationRefunds } from './stripe/refunds'
import { donationStripeWebhooks } from './stripe/webhooks'
import { translations } from './translations'

/** The slug the plugin registers under, by which the app finds it. */
const DONATION_PLUGIN_SLUG = '@pravahaone/payload-donation'

declare module 'payload' {
  interface RegisteredPlugins {
    [DONATION_PLUGIN_SLUG]: DonationOptions
  }
}

/**
 * The paths of the plugin's pages with the default `accountPath`; the app
 * mounts a page at each.
 */
export const DONATION_PATHS = [
  `/${DONATION_SEGMENT}/donate`,
  `/${DONATION_SEGMENT}/verify/*`,
  DEFAULT_ACCOUNT_PATH,
] as const

/**
 * Adds donations to a Payload app: the `donations` collection, one document
 * per donation whatever the payment method, and `recurring-donations`, which
 * follows a recurring donation's Stripe subscription. Card donations go through
 * Stripe Checkout and are recorded by webhook; staff enter the others. The
 * receipt and annual letter carry a code anyone can verify.
 *
 * Requires the payment plugin, which holds the Stripe adapter, the webhook
 * route, the payments inbox and the ways to pay; throws at start-up without
 * it. Runs after the location plugin, an optional one: with it, a donation is
 * for a location and its receipt names that location's legal entity; without
 * it, the receipt names `receipt.issuer`.
 *
 * @example
 * ```ts
 * plugins: [
 *   paymentPlugin({ ... }),
 *   donationPlugin({
 *     access: {
 *       manageDonations: ({ req }) => req.user?.role === 'admin',
 *       readDonations: ({ req }) => req.user?.role === 'admin',
 *     },
 *     notify: { failedPayments: () => ['finance@example.org'] },
 *   }),
 * ]
 * ```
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
    assertPermissionsGiven('donation', DONATION_PERMISSIONS, options.access)
    assertRecipientsGiven('donation', ['failedPayments'], options.notify)
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    if (!places && options.paypalByLocation?.length) {
      throw new Error(
        `donation: paypalByLocation names locations, and the app has no "${LOCATIONS_SLUG}"; leave it out.`,
      )
    }
    if (places && options.receipt?.issuer) {
      throw new Error(
        `donation: a receipt is issued by the legal entity of its donation's location where the app has "${LOCATIONS_SLUG}"; leave \`receipt.issuer\` out.`,
      )
    }
    const resolved = { ...resolveDonationOptions(options), places }
    donationOptionsStore.remember(payloadConfig, resolved)
    mergeTranslations(payloadConfig, translations)

    // A disabled plugin's collections keep their fields and lose their
    // endpoints (checkout, billing portal, receipt).
    const inert = (collection: CollectionConfig): CollectionConfig =>
      options.disabled ? { ...collection, endpoints: [] } : collection
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'donation',
          inert(createDonationsCollection(resolved)),
          resolved.overrides.donations,
        ),
      ),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'donation',
          inert(createRecurringDonationsCollection(resolved)),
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
    // A disabled plugin keeps its collections and fields, so the database
    // schema stays the same for migrations, and adds none of what follows.
    if (options.disabled) return payloadConfig

    // The plugin locks rows, which needs transactions: warn at start-up where
    // the database opens none.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'donation')
    }
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      ...donationLetterEndpoints,
      donationVerifyEndpoint,
      createLogoEndpoint(resolved.letter.logo),
    ]
    // A legal entity that receipts a donation cannot be deleted.
    payloadConfig.collections = payloadConfig.collections.map((collection) =>
      collection.slug === LEGAL_ENTITIES_SLUG
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                assertNoReceiptedDonations,
              ],
            },
          }
        : collection,
    )
    // An account cannot be closed or deleted while its recurring donation
    // runs.
    payloadConfig.collections = payloadConfig.collections.map((collection) =>
      collection.slug === resolved.slugMap.users
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                assertNoRecurringDonationOnClose,
              ],
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                assertNoRecurringDonationOnDelete,
              ],
            },
          }
        : collection,
    )
    // Registered with the payment plugin: the Stripe event handlers, refunds
    // and disputes, the payments inbox target, and the recorder of a donation
    // made in person.
    registerStripeWebhooks(payloadConfig, 'donation', donationStripeWebhooks)
    registerRefunds(payloadConfig, donationRefunds)
    registerAllocationTargets(payloadConfig, [donationsTarget])
    registerDonationRecorder(payloadConfig, recordCounterDonation)

    // With the location plugin, a donation needs a location and takes the
    // main one by default, so an app with no location records no donation,
    // not even a card donation. Warn at start-up, not at the first donation.
    if (!places) return payloadConfig
    const onInit = payloadConfig.onInit
    payloadConfig.onInit = async (payload) => {
      await onInit?.(payload)
      // A failed read never stops start-up: before the first migration there
      // is no table.
      const main = await getMainLocation(payload).catch(() => undefined)
      if (main === null) {
        payload.logger.warn(
          'donation: there is no location yet, so no donation can be recorded. Create one; the first is the main location.',
        )
      }
    }

    return payloadConfig
  },
})
