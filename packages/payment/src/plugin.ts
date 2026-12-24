import { definePlugin, type CollectionConfig } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  assertNoDeleteRefused,
  mergeTranslations,
  PLUGIN_ORDER,
  assertCollectionsPresent,
  assertPermissionsGiven,
  restrictAuthorshipToStaff,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import { importBankCsvCommand } from './cli/import-bank-csv'
import { importBankFeedCommand } from './cli/import-bank-feed'
import { queueBankFeedRead, importBankFeedTask } from './feed/bank-feed'
import { stripeCustomerField } from './fields/stripe-customer'
import { createIncomingPaymentsCollection } from './inbox/create-incoming-payments-collection'
import { createPayerPairingsCollection } from './inbox/create-payer-pairings-collection'
import {
  deleteCustomerOfErased,
  deleteCustomersWithMembers,
  deletePayerRecordsWithMember,
  erasePayerRecords,
} from './inbox/erase-with-member'
import { paymentInstructionsEndpoint } from './instructions/read'
import {
  paymentOptionsStore,
  resolvePaymentOptions,
  type PaymentOptions,
  type ResolvedPaymentOptions,
} from './options'
import { REFUND_STRIPE_WEBHOOKS } from './refunds/webhooks'
import { canReadReportsField } from './reports/access'
import { createPaymentReportsCollection } from './reports/create-payment-reports-collection'
import { deleteMemberReports } from './reports/delete-with-member'
import { flagUnfoundReportsTask } from './reports/not-found'
import { settlePaidReportTask } from './reports/reports'
import { PAYMENT_PERMISSIONS } from './roles'
import {
  registerStripeWebhooks,
  createStripeWebhookEndpoint,
} from './stripe/webhooks'
import { translations } from './translations'

/**
 * The slug the plugin registers under, by which a plugin that charges finds
 * it in `plugins`.
 */
export const PAYMENT_PLUGIN_SLUG = '@pravahaone/payload-payment'

/**
 * Returns the plugin's collection as a disabled plugin adds it: no endpoint,
 * and each panel that acts through one disabled; its documents can still be
 * read.
 */
const inert = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: [],
  fields: collection.fields.map((field) =>
    field.type === 'ui'
      ? { ...field, admin: { ...field.admin, disabled: true } }
      : field,
  ),
})

declare module 'payload' {
  interface RegisteredPlugins {
    [PAYMENT_PLUGIN_SLUG]: PaymentOptions
  }
}

/**
 * Adds payments to a Payload app: the card processor as an adapter the app
 * configures, the account's one processor customer on the app's auth
 * collection, one Stripe webhook route on which every plugin's handlers
 * register, the payments inbox for money that arrives outside the
 * processor, the payments members report sending that way, and the ways to
 * pay the app lists in its `waysToPay` option, worded for a reader.
 *
 * Runs before the plugins that charge (`PLUGIN_ORDER.payments`), so what
 * they extend is there when they run; such a plugin finds this one by its
 * slug and throws at start-up without it.
 *
 * @example
 * ```ts
 * plugins: [
 *   paymentPlugin({
 *     access: {
 *       managePaymentInstructions: ({ req }) => req.user?.role === 'admin',
 *       reconcilePayments: ({ req }) => req.user?.role === 'admin',
 *     },
 *     processors: [stripeAdapter({ secretKey, webhookSecret })],
 *     waysToPay: [{ method: 'zelle', handle: 'pay@example.org' }],
 *   }),
 * ]
 * ```
 */
export const paymentPlugin = definePlugin<PaymentOptions>({
  slug: PAYMENT_PLUGIN_SLUG,
  order: PLUGIN_ORDER.payments,
  plugin: async ({ config: payloadConfig, options }) => {
    assertPermissionsGiven('payment', PAYMENT_PERMISSIONS, options.access)
    const resolved = resolvePaymentOptions(
      options,
      payloadConfig.localization
        ? payloadConfig.localization.defaultLocale
        : 'en',
    )
    // Disabled, it charges nothing and reads no bank: a plugin that asks
    // finds no processor, and the inbox offers no import.
    const used: ResolvedPaymentOptions = options.disabled
      ? {
          ...resolved,
          bank: { ...resolved.bank, feed: undefined, profiles: new Map() },
          processors: [],
        }
      : resolved
    paymentOptionsStore.remember(payloadConfig, used)
    mergeTranslations(payloadConfig, translations)
    assertCollectionsPresent('payment', payloadConfig, used.slugMap)

    const own = [
      await applyCollectionOverride(
        'payment',
        createIncomingPaymentsCollection(used),
        used.overrides.incomingPayments,
      ),
      await applyCollectionOverride(
        'payment',
        createPayerPairingsCollection(used),
        used.overrides.payerPairings,
      ),
      // A member reads their own reports: the stamps are staff's.
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'payment',
          createPaymentReportsCollection(used),
          used.overrides.paymentReports,
        ),
        canReadReportsField,
      ),
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(options.disabled ? own.map(inert) : own),
    ]
    const { users } = used.slugMap
    if (!payloadConfig.collections.some(({ slug }) => slug === users)) {
      throw new Error(
        `payment: no collection with slug "${users}"; list the plugin that adds it before this one.`,
      )
    }
    // The plugin's field replaces an app field of the same name, so a
    // customer id is never written by its account. The account hooks stay
    // when disabled, as a report's required member would stop the delete.
    // The documents go inside the write's transaction; the Stripe customer
    // goes after it, once no later plugin's hook can refuse the write, since
    // Stripe cannot undo a deleted customer.
    payloadConfig.collections = payloadConfig.collections.map((collection) =>
      collection.slug === users
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                erasePayerRecords,
              ],
              afterChange: [
                ...(collection.hooks?.afterChange ?? []),
                deleteCustomerOfErased,
              ],
              // The reports go first: the auth adapter's own hook refuses to
              // delete a user whom another table still requires.
              beforeDelete: [
                deleteMemberReports,
                ...(collection.hooks?.beforeDelete ?? []),
                deletePayerRecordsWithMember,
              ],
              afterOperation: [
                ...(collection.hooks?.afterOperation ?? []),
                assertNoDeleteRefused,
                deleteCustomersWithMembers,
              ],
            },
            fields: [
              ...collection.fields.filter(
                (field) =>
                  !fieldAffectsData(field) || field.name !== 'stripeCustomerId',
              ),
              stripeCustomerField(),
            ],
          }
        : collection,
    )
    const stripe = resolved.processors.find(({ name }) => name === 'stripe')
    const feed = resolved.bank.feed
    if (feed?.processor === 'stripe' && !stripe) {
      throw new Error(
        'payment: the bank feed reads through Stripe, and no Stripe adapter is configured. List `stripeAdapter({ secretKey, … })` in `processors` too.',
      )
    }
    // A task's slug is a value in Payload's jobs table, and a schedule adds
    // its stats global, so the tasks stay when disabled: the feed's two find
    // no feed, and the report's runs only when another plugin queues it.
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        settlePaidReportTask,
        ...(feed
          ? [
              importBankFeedTask(resolved.bank.schedule.read),
              // Only a feed shows a payment soon enough to call a report's
              // number unfound.
              flagUnfoundReportsTask(resolved.bank.schedule.flagUnfound),
            ]
          : []),
      ],
    }
    // The schema stays when disabled, so migrations do not change.
    if (options.disabled) return payloadConfig

    // A row lock fails where no transaction opens; the plugin warns at
    // start-up.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'payment')
    }
    registerStripeWebhooks(payloadConfig, 'payment', REFUND_STRIPE_WEBHOOKS)
    if (feed) {
      registerStripeWebhooks(
        payloadConfig,
        'payment:bank-feed',
        Object.fromEntries(
          (feed.refreshedBy ?? []).map((event) => [event, queueBankFeedRead]),
        ),
      )
    }
    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      // The ways to pay, worded for a reader.
      paymentInstructionsEndpoint,
      // The route is mounted only with an adapter: without one there is
      // nothing to verify a signature with, and no plugin can have charged.
      ...(stripe ? [createStripeWebhookEndpoint(stripe)] : []),
    ]
    // `cli: false` turns Payload's CLI off, which the commands must not undo.
    if (payloadConfig.cli !== false) {
      const cli = payloadConfig.cli || {}
      payloadConfig.cli = {
        ...cli,
        commands: {
          'payment:import-bank-csv': importBankCsvCommand,
          ...(feed
            ? { 'payment:import-bank-feed': importBankFeedCommand }
            : {}),
          ...cli.commands,
        },
      }
    }

    return payloadConfig
  },
})
