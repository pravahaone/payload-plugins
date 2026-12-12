import { definePlugin } from 'payload'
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
    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = payloadConfig
    payloadConfig.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'payment')
    }
    requirePermissions('payment', PAYMENT_PERMISSIONS, options.access)
    const resolved = resolvePaymentOptions(options)
    paymentOptionsStore.remember(payloadConfig, resolved)
    mergeTranslations(payloadConfig, translations)
    requireCollections('payment', payloadConfig, resolved.slugs)

    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      await withOverride(
        'payment',
        incomingPayments(resolved),
        resolved.overrides.incomingPayments,
      ),
      await withOverride(
        'payment',
        payerPairings(resolved),
        resolved.overrides.payerPairings,
      ),
      // A member reads their own reports: the stamps are staff's.
      staffOnlyAuthorship(
        await withOverride(
          'payment',
          paymentReports(resolved),
          resolved.overrides.paymentReports,
        ),
        reportsStaff,
      ),
    ]
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      staffOnlyAuthorship(paymentInstructions(resolved)),
    ]
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [...(payloadConfig.jobs?.tasks ?? []), settlePaidReportTask],
    }
    const { users } = resolved.slugs
    if (!payloadConfig.collections?.some(({ slug }) => slug === users)) {
      throw new Error(
        `payment: no collection with slug "${users}"; list the plugin that adds it before this one.`,
      )
    }
    // The plugin's column takes the place of a site's of the same name: a
    // customer id is guarded, never written by its account. An account's
    // payment reports go with it, since only this module knows they exist.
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
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                deleteMemberReports,
                deletePayerRecordsWithMember,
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
    registerStripeWebhooks(payloadConfig, 'payment', REFUND_STRIPE_WEBHOOKS)
    const stripe = resolved.processors.find(({ name }) => name === 'stripe')
    const feed = resolved.bank.feed
    if (feed) {
      if (feed.processor === 'stripe' && !stripe) {
        throw new Error(
          'payment: the bank feed reads through Stripe, and no Stripe adapter is configured. List `stripeAdapter({ secretKey, … })` in `processors` too.',
        )
      }
      payloadConfig.jobs = {
        ...payloadConfig.jobs,
        tasks: [
          ...(payloadConfig.jobs?.tasks ?? []),
          readBankFeedTask(resolved.bank.schedule.read),
          // Only a feed shows a payment soon enough to call a report's number unfound.
          flagUnfoundReportsTask(resolved.bank.schedule.flagUnfound),
        ],
      }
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
    const cli = payloadConfig.cli || {}
    payloadConfig.cli = {
      ...cli,
      commands: {
        'payment:import-bank-csv': importBankCsvCommand,
        ...(feed ? { 'payment:import-bank-feed': readBankFeedCommand } : {}),
        ...cli.commands,
      },
    }

    return payloadConfig
  },
})
