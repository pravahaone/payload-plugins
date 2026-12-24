import type Stripe from 'stripe'

import type { Endpoint } from 'payload'

import {
  formatMessage,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { getMinorUnits } from '@pravahaone/payload-payment/lib'
import {
  ensureStripeCustomer,
  getStripeCheckoutLocale,
  getStripeClient,
  getStripeSiteMark,
} from '@pravahaone/payload-payment/stripe'
import { isZoneName } from '@pravahaone/shared'
import {
  readJsonBody,
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { getCoveredFee } from '../lib/processing-fee'
import { buildDonationPath } from '../lib/routes'
import { getDonationMessages, type DonationMessages } from '../messages'
import { getDonationOptions } from '../options'
import { getMainLocation } from '../server/locations'
import { LOCATIONS_SLUG } from '../slugs'
import { DONATION_PAYMENT_TYPE } from '../stripe/webhooks'
import type { User } from '../types'

/** The captcha action of a donation, as the donate page's widget names it. */
const GIVE_CAPTCHA_ACTION = 'give'

/**
 * The `POST /api/donations/checkout` endpoint, which opens a hosted Stripe
 * Checkout session for a one-time or monthly donation and answers its `url`.
 * A signed-out visitor passes `captcha.verify` first and gives their email on
 * Stripe's page. A signed-in donor pays as their account's Stripe customer, so
 * the webhook links the donation to the account without matching an email.
 *
 * It writes nothing: the webhook records the donation, so an abandoned
 * checkout leaves no trace. The payment methods are those enabled in the
 * Stripe Dashboard that suit the session's mode, currency and amount.
 */
export const createCheckoutEndpoint: Endpoint = {
  method: 'post',
  path: '/checkout',
  handler: async (req) => {
    // Read as the plugin's type: an app with no generated types gets the
    // fallback type rather than Payload's untyped document.
    const user = req.user as null | User
    const { captcha, currency, places, processingFee } = getDonationOptions(
      req.payload,
    )

    // Without `captcha.verify`, nothing is checked.
    if (!user) {
      const checked = (await captcha.verify?.(
        req.headers.get('x-captcha-response'),
        GIVE_CAPTCHA_ACTION,
      )) ?? { ok: true }
      if (!checked.ok) {
        req.payload.logger.warn({
          msg: 'donations/checkout: a visitor refused by captcha',
          reason: checked.reason,
        })
        throw createRefusalError(
          403,
          'donation.refusals.captcha',
          'Verification failed. Please complete the challenge and try again.',
        )
      }
    }

    const body = await readJsonBody<{
      amount?: unknown
      coverFee?: unknown
      currency?: unknown
      frequency?: unknown
      locale?: unknown
      location?: unknown
      timezone?: unknown
    }>(req)

    const amount = Number(body?.amount)
    // The plugin's currency, never the caller's: the webhook records and
    // receipts a donation in it, so a session in any other would be recorded
    // as an amount it is not. A body that names another is refused.
    if (
      body?.currency !== undefined &&
      (typeof body.currency !== 'string' ||
        body.currency.toLowerCase() !== currency)
    ) {
      throw createRefusalError(
        400,
        'donation.refusals.checkoutNotStarted',
        `Donations here are taken in ${currency.toUpperCase()}.`,
      )
    }
    const frequency = body?.frequency === 'monthly' ? 'monthly' : 'one-time'
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : getDefaultLocale(req.payload)

    // A major unit of the currency at least: a dollar, a yen, a dinar.
    if (!Number.isInteger(amount) || amount < getMinorUnits(currency)) {
      throw createRefusalError(
        400,
        'donation.refusals.amountTooSmall',
        'That amount is below the smallest donation this site can take.',
      )
    }

    // An app that does not offer the fee refuses a request to cover it,
    // rather than charge less than the donor was shown.
    if (body?.coverFee === true && !processingFee) {
      throw createRefusalError(
        400,
        'donation.refusals.feeNotOffered',
        'This site does not offer to cover the processing fee. Untick the box and try again.',
      )
    }

    // The location's slug goes into the metadata of the session and of the
    // payment or subscription, so Stripe's reports can be split by it. A slug
    // that names no active location gives the main location.
    const chosen =
      places && typeof body?.location === 'string' && body.location
        ? await req.payload.findOne({
            collection: LOCATIONS_SLUG,
            depth: 0,
            overrideAccess: true,
            req,
            where: {
              and: [
                { slug: { equals: body.location } },
                { active: { equals: true } },
              ],
            },
          })
        : undefined
    // With none chosen, the main location is named here too, so every payment
    // at Stripe names its location.
    const main =
      places && !chosen?.slug
        ? await getMainLocation(req.payload, req).catch(() => null)
        : null
    const donationLocation = places ? (chosen?.slug ?? main?.slug) : undefined
    const donationFor: Record<string, string> = {
      paymentType: DONATION_PAYMENT_TYPE,
      ...(donationLocation ? { location: donationLocation } : {}),
    }
    // The app's mark goes last on the session, payment and subscription, so
    // nothing overrides it and another app on the Stripe account skips them.
    const siteMark = getStripeSiteMark(req.payload).metadata

    // The fee the donor covers, worked out here at the `processingFee` rates
    // and never taken from the form. The charge, the donation's amount and the
    // receipt include it; the metadata keeps it apart for reports.
    const coveredFee =
      body?.coverFee === true && processingFee
        ? getCoveredFee(amount, processingFee, frequency)
        : 0
    const feeMetadata: Record<string, string> =
      coveredFee > 0 ? { coveredFee: String(coveredFee) } : {}

    const donateUrl = `${req.payload.config.serverURL}${buildDonationPath(locale, 'donate')}`

    const lineItem = (
      name: string,
      unitAmount: number,
    ): Stripe.Checkout.SessionCreateParams.LineItem => ({
      price_data: {
        currency,
        product_data: { name },
        unit_amount: unitAmount,
        ...(frequency === 'monthly'
          ? { recurring: { interval: 'month' as const } }
          : {}),
      },
      quantity: 1,
    })
    const lines = await lineNames(
      req.payload,
      locale,
      chosen?.name ?? main?.name,
    )
    const lineItems = [
      lineItem(
        frequency === 'monthly' ? lines.monthlyLine : lines.line,
        amount,
      ),
      ...(coveredFee > 0 ? [lineItem(lines.feeLine, coveredFee)] : []),
    ]

    try {
      const stripe = getStripeClient(req.payload)
      // The account's one Stripe customer, shared with its other payments, so
      // a saved payment method is offered again. For a guest, Stripe makes a
      // customer where a monthly donation needs one.
      const signedIn = user
        ? {
            ...(user.publicId ? { client_reference_id: user.publicId } : {}),
            customer: await ensureStripeCustomer({
              payload: req.payload,
              user,
            }),
            saved_payment_method_options: {
              payment_method_save: 'enabled' as const,
            },
          }
        : {}

      const session = await stripe.checkout.sessions.create({
        cancel_url: `${donateUrl}?canceled=1`,
        ...signedIn,
        line_items: lineItems,
        locale: getStripeCheckoutLocale(req.payload, locale),
        metadata: {
          // The language the donation's mail is in where no account says.
          locale,
          ...donationFor,
          ...feeMetadata,
          // The donor's time zone, which the donation's day is read in;
          // without it, the location's.
          ...(isZoneName(body?.timezone) ? { timezone: body.timezone } : {}),
          ...siteMark,
        },
        mode: frequency === 'monthly' ? 'subscription' : 'payment',
        // Stripe offers `donate` in payment mode only.
        ...(frequency === 'monthly' ? {} : { submit_type: 'donate' as const }),
        ...(frequency === 'monthly'
          ? {
              subscription_data: {
                metadata: { ...donationFor, ...feeMetadata, ...siteMark },
              },
            }
          : {
              payment_intent_data: {
                metadata: { ...donationFor, ...feeMetadata, ...siteMark },
              },
            }),
        success_url: `${req.payload.config.serverURL}${buildDonationPath(locale, 'donate/success')}?session_id={CHECKOUT_SESSION_ID}`,
      })

      if (!session.url) {
        throw new Error('Stripe did not return a Checkout Session URL.')
      }

      return Response.json({ url: session.url })
    } catch (error) {
      req.payload.logger.error({
        err: error,
        msg: 'donations/checkout: failed to create a Stripe Checkout Session',
      })

      throw createRefusalError(
        502,
        'donation.refusals.checkoutNotStarted',
        'Could not start checkout. Please try again.',
      )
    }
  },
}

/**
 * Returns the line names on Stripe's page, in the language of the page the
 * donor came from, with the app's name and the location's name as values the
 * wording may use.
 */
const lineNames = async (
  payload: Parameters<typeof buildSiteEmailContext>[0],
  locale: string,
  place: unknown,
): Promise<DonationMessages['donation']['checkout']> => {
  const { site } = await buildSiteEmailContext(payload, locale)
  const strings = ((await getDonationMessages(locale)) as DonationMessages)
    .donation.checkout
  const values = {
    place: typeof place === 'string' ? place : '',
    site: site.name,
  }
  return {
    feeLine: formatMessage(locale, strings.feeLine, values),
    line: formatMessage(locale, strings.line, values),
    monthlyLine: formatMessage(locale, strings.monthlyLine, values),
  }
}
