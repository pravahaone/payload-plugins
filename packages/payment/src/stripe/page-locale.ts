import type Stripe from 'stripe'

import type { BasePayload } from 'payload'

import { findSupportedLocale } from '@pravahaone/shared'
import { getDefaultLocale } from '@pravahaone/shared/payload'

/**
 * The languages Checkout supports, read on 24 December 2026.
 *
 * @see https://docs.stripe.com/api/checkout/sessions/create#create_checkout_session-locale
 */
const CHECKOUT_LOCALES = [
  'ar',
  'bg',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'en-GB',
  'es',
  'es-419',
  'et',
  'fi',
  'fil',
  'fr',
  'fr-CA',
  'he',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'lv',
  'ms',
  'mt',
  'nb',
  'nl',
  'pl',
  'pt',
  'pt-BR',
  'ro',
  'ru',
  'sk',
  'sl',
  'sv',
  'th',
  'tr',
  'vi',
  'zh',
  'zh-HK',
  'zh-TW',
] as const satisfies readonly Stripe.Checkout.SessionCreateParams.Locale[]

/**
 * The languages the billing portal supports, read on 24 December 2026.
 *
 * @see https://docs.stripe.com/api/customer_portal/sessions/create#create_portal_session-locale
 */
const PORTAL_LOCALES = [
  'bg',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'en-AU',
  'en-CA',
  'en-GB',
  'en-IE',
  'en-IN',
  'en-NZ',
  'en-SG',
  'es',
  'es-419',
  'et',
  'fi',
  'fil',
  'fr',
  'fr-CA',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'lv',
  'ms',
  'mt',
  'nb',
  'nl',
  'pl',
  'pt',
  'pt-BR',
  'ro',
  'ru',
  'sk',
  'sl',
  'sv',
  'th',
  'tr',
  'vi',
  'zh',
  'zh-HK',
  'zh-TW',
] as const satisfies readonly Stripe.BillingPortal.SessionCreateParams.Locale[]

/** Returns `zh-TW` for Chinese named by its script, as Stripe does not. */
const getStripeCode = (locale: string): string =>
  /^zh-hant\b/i.test(locale) ? 'zh-TW' : locale

/**
 * Returns the `locale` of a Checkout session opened from a page in
 * `locale`: that language, else the app's default one, else undefined,
 * where Stripe follows the browser.
 */
export const getStripeCheckoutLocale = (
  payload: Pick<BasePayload, 'config'>,
  locale: string,
): Stripe.Checkout.SessionCreateParams.Locale | undefined =>
  findSupportedLocale(
    CHECKOUT_LOCALES,
    getStripeCode(locale),
    getStripeCode(getDefaultLocale(payload)),
  )

/**
 * Returns the `locale` of a billing portal session opened from a page in
 * `locale`: that language, else the app's default one, else undefined,
 * where Stripe follows the customer or the browser.
 */
export const getStripePortalLocale = (
  payload: Pick<BasePayload, 'config'>,
  locale: string,
): Stripe.BillingPortal.SessionCreateParams.Locale | undefined =>
  findSupportedLocale(
    PORTAL_LOCALES,
    getStripeCode(locale),
    getStripeCode(getDefaultLocale(payload)),
  )
