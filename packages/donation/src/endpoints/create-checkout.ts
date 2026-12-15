import type Stripe from 'stripe'

import type { Endpoint } from 'payload'

import {
  formatMessage,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { minorUnitsOf } from '@pravahaone/payload-payment/lib'
import {
  ensureStripeCustomer,
  stripeSiteMark,
} from '@pravahaone/payload-payment/stripe'
import { isZoneName } from '@pravahaone/shared'
import {
  readJsonBody,
  refuse,
  defaultLocaleOf,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { coveredFeeOf } from '../lib/processing-fee'
import { donationPath } from '../lib/routes'
import { donationMessages, type DonationMessages } from '../messages'
import { donationOptions } from '../options'
import { readMainLocation } from '../server/places'
import { LOCATIONS_SLUG } from '../slugs'
import { getStripeClient } from '../stripe/client'
import { DONATION_PAYMENT_TYPE } from '../stripe/webhooks'
import type { User } from '../types'

/** The challenge a visitor's gift answers, as the give page's widget names it. */
const GIVE_CAPTCHA_ACTION = 'give'

/**
 * `POST /api/donations/checkout`: a hosted Checkout Session for a one-time
 * or recurring donation. Hosted, not an embedded Elements form:
 * the plugin wires no publishable key, and a hosted session needs none.
 *
 * The payment methods are the site's Stripe Dashboard settings, not
 * a list here: Stripe offers what is enabled there
 * and compatible with the session's mode, currency and amount, so a
 * monthly donation sees only what can recur, and Apple Pay and Google Pay
 * ride with a card. A method that settles after checkout (a bank debit)
 * is recorded by the `checkout.session.async_payment_*` handlers once it
 * clears, whichever method it was. The donor may keep what they paid with
 * for next time; Checkout offers it again on the same customer.
 *
 * A guest donates too, past the page's challenge,
 * since each request opens a session at the processor: Stripe's page asks
 * their email, and the webhook records the gift under it. A signed-in donor
 * donates as their account's one Stripe customer, which is how the webhook
 * links the gift to the account without guessing from an email, and with
 * their public id as the session's `client_reference_id` where the site's
 * accounts carry one. Nothing is written here: the webhook is the only
 * writer, so an abandoned checkout leaves no trace.
 */
export const createCheckoutEndpoint: Endpoint = {
  method: 'post',
  path: '/checkout',
  handler: async (req) => {
    // Read as the module's type: a site with no generated types gets the
    // fallback rather than Payload's untyped document.
    const user = req.user as null | User
    const { captcha, currency, places, processingFee } = donationOptions(
      req.payload,
    )

    // Without the site's check (`captcha.verify`) nothing is enforced.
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
        throw refuse(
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
      timeZone?: unknown
    }>(req)

    const amount = Number(body?.amount)
    // The plugin's currency, never the caller's: the webhook records and
    // receipts a gift in it, so a session in any other would be recorded
    // as an amount it is not. A body that names another is refused.
    if (
      body?.currency !== undefined &&
      (typeof body.currency !== 'string' ||
        body.currency.toLowerCase() !== currency)
    ) {
      throw refuse(
        400,
        'donation.refusals.checkoutNotStarted',
        `Donations here are taken in ${currency.toUpperCase()}.`,
      )
    }
    const frequency = body?.frequency === 'monthly' ? 'monthly' : 'one-time'
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : defaultLocaleOf(req.payload)

    // A major unit of the currency at least: a dollar, a yen, a dinar.
    if (!Number.isInteger(amount) || amount < minorUnitsOf(currency)) {
      throw refuse(
        400,
        'donation.refusals.amountTooSmall',
        'That amount is below the smallest donation this site can take.',
      )
    }

    // An app that does not offer the fee refuses a request to cover it,
    // rather than charge less than the donor was shown.
    if (body?.coverFee === true && !processingFee) {
      throw refuse(
        400,
        'donation.refusals.feeNotOffered',
        'This site does not offer to cover the processing fee. Untick the box and try again.',
      )
    }

    // The location the donation is for, by slug. It rides
    // in the session's metadata, and on the payment or the subscription so
    // the processor's own reports can be split by it. A slug that names no
    // active location is dropped: the donation is then the main location's.
    // A site without locations names none.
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
    // None chosen is the main location's, said here too so every payment at
    // the processor names its location.
    const main =
      places && !chosen?.slug
        ? await readMainLocation(req.payload, req).catch(() => null)
        : null
    const donationLocation = places ? (chosen?.slug ?? main?.slug) : undefined
    const donationFor: Record<string, string> = {
      paymentType: DONATION_PAYMENT_TYPE,
      ...(donationLocation ? { location: donationLocation } : {}),
    }
    // The site's mark goes last on the session, the payment and the
    // subscription alike, so a site sharing the Stripe account leaves them.
    const siteMark = stripeSiteMark(req.payload).metadata

    // What the donor adds to cover the processor's fee, worked out here at
    // the rates of the plugin's `processingFee` option and never taken from
    // the form. It is part of the donation: the charge, the ledger's amount
    // and the receipt all include it, and the metadata keeps it apart for
    // reporting.
    const coveredFee =
      body?.coverFee === true && processingFee
        ? coveredFeeOf(amount, processingFee, frequency)
        : 0
    const feeMetadata: Record<string, string> =
      coveredFee > 0 ? { coveredFee: String(coveredFee) } : {}

    const donateUrl = `${req.payload.config.serverURL}${donationPath(locale, 'donate')}`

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
      // The account's one Stripe customer, so a
      // recurring donation and a booking's card on file share it, and the
      // method saved for next time is offered again. A guest's is Stripe's
      // to make, where a monthly gift needs one.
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
        metadata: {
          // The language the gift's mail is in where no account says.
          locale,
          ...donationFor,
          ...feeMetadata,
          // Where the donor gives from, which the gift's day is read in; none, and it is the location's.
          ...(isZoneName(body?.timeZone) ? { timeZone: body.timeZone } : {}),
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
        success_url: `${req.payload.config.serverURL}${donationPath(locale, 'donate/success')}?session_id={CHECKOUT_SESSION_ID}`,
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

      throw refuse(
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
  payload: Parameters<typeof siteEmailContext>[0],
  locale: string,
  place: unknown,
): Promise<DonationMessages['donation']['checkout']> => {
  const { site } = await siteEmailContext(payload, locale)
  const strings = ((await donationMessages(locale)) as DonationMessages)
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
