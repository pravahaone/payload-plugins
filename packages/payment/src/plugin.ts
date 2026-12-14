import { definePlugin, type CollectionConfig } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  mergeTranslations,
  PLUGIN_ORDER,
  requireCollections,
  requirePermissions,
  staffOnlyAuthorship,
  warnWithoutTransactions,
  withOverride,
} from '@pravahaone/shared/payload'

import { importBankCsvCommand } from './cli/import-bank-csv'
import { readBankFeedCommand } from './cli/read-bank-feed'
import { queueBankFeedRead, readBankFeedTask } from './feed/bank-feed'
import { stripeCustomerField } from './fields/stripe-customer'
import {
  deleteCustomerOfErased,
  deleteCustomerWithMember,
  deletePayerRecordsWithMember,
  erasePayerRecords,
} from './inbox/erase-with-member'
import { incomingPayments } from './inbox/incoming-payments'
import { payerPairings } from './inbox/payer-pairings'
import { paymentInstructions } from './instructions/global'
import { paymentInstructionsEndpoint } from './instructions/read'
import {
  paymentOptionsStore,
  resolvePaymentOptions,
  type PaymentOptions,
  type ResolvedPaymentOptions,
} from './options'
import { REFUND_STRIPE_WEBHOOKS } from './refunds/webhooks'
import { reportsStaff } from './reports/access'
import { deleteMemberReports } from './reports/delete-with-member'
import { flagUnfoundReportsTask } from './reports/not-found'
import { paymentReports } from './reports/payment-reports'
import { settlePaidReportTask } from './reports/reports'
import { PAYMENT_PERMISSIONS } from './roles'
import {
  registerStripeWebhooks,
  stripeWebhookEndpoint,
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
 * Payments as a plugin: the
 * card processor as an adapter the site configures, the account's one
 * processor customer on the site's auth collection, the webhook route every
 * module's handlers register on (one URL a site gives Stripe), the
 * payments inbox for money that arrives outside the processor,
 * the payments members report sending that way, and the ways to pay a site
 * publishes. Runs before the modules that charge
 * (`PLUGIN_ORDER.payments`), so what they extend is there when they run;
 * a module checks the plugin is there by its slug and refuses to boot
 * without it. It tells a platform nothing of itself.
 */
export const paymentPlugin = definePlugin<PaymentOptions>({
  slug: PAYMENT_PLUGIN_SLUG,
  order: PLUGIN_ORDER.payments,
  plugin: async ({ config: payloadConfig, options }) => {
    requirePermissions('payment', PAYMENT_PERMISSIONS, options.access)
    const resolved = resolvePaymentOptions(options)
    // Disabled, it charges nothing and reads no bank: a module that asks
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
    requireCollections('payment', payloadConfig, used.slugs)

    const own = [
      await withOverride(
        'payment',
        incomingPayments(used),
        used.overrides.incomingPayments,
      ),
      await withOverride(
        'payment',
        payerPairings(used),
        used.overrides.payerPairings,
      ),
      // A member reads their own reports: the stamps are staff's.
      staffOnlyAuthorship(
        await withOverride(
          'payment',
          paymentReports(used),
          used.overrides.paymentReports,
        ),
        reportsStaff,
      ),
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...(options.disabled ? own.map(inert) : own),
    ]
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      staffOnlyAuthorship(paymentInstructions(used)),
    ]
    const { users } = used.slugs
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
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                deleteMemberReports,
                deletePayerRecordsWithMember,
              ],
              afterDelete: [
                ...(collection.hooks?.afterDelete ?? []),
                deleteCustomerWithMember,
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
              readBankFeedTask(resolved.bank.schedule.read),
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
      ...(stripe ? [stripeWebhookEndpoint(stripe)] : []),
    ]
    // `cli: false` turns Payload's CLI off, which the commands must not undo.
    if (payloadConfig.cli !== false) {
      const cli = payloadConfig.cli || {}
      payloadConfig.cli = {
        ...cli,
        commands: {
          'payment:import-bank-csv': importBankCsvCommand,
          ...(feed ? { 'payment:import-bank-feed': readBankFeedCommand } : {}),
          ...cli.commands,
        },
      }
    }

    return payloadConfig
  },
})
