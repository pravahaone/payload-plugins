import type { Endpoint } from 'payload'

import {
  getStripeClient,
  getStripePortalLocale,
  sanitizeError,
} from '@pravahaone/payload-payment/stripe'
import {
  readJsonBody,
  createRefusalError,
  requireUser,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { isDonorAccount } from '../access/predicates'
import { getDonationOptions } from '../options'
import type { RecurringDonation } from '../types'

/**
 * The `POST /api/recurring-donations/portal` endpoint, which opens Stripe's
 * billing portal for the signed-in donor to change or cancel a recurring
 * donation. It finds the donor's subscription, the one the body names by `id`
 * or else the active one, and answers with the portal session's `url`.
 */
export const createPortalEndpoint: Endpoint = {
  method: 'post',
  path: '/portal',
  handler: async (req) => {
    const user = requireUser(req, 'donation.refusals.signInRequired')

    const body = await readJsonBody<{ id?: unknown; locale?: unknown }>(req)
    const locale = isSiteLocale(req.payload, body?.locale)
      ? body.locale
      : getDefaultLocale(req.payload)
    const id =
      typeof body.id === 'string' || typeof body.id === 'number'
        ? body.id
        : null

    // Read as the plugin's type: an app with no generated types gets the
    // fallback type rather than Payload's untyped document.
    const docs = (
      await req.payload.find({
        collection: 'recurring-donations',
        depth: 0,
        limit: 0,
        overrideAccess: true,
        req,
        sort: '-createdAt',
        where: {
          and: [
            { donor: { equals: user.id } },
            { processor: { equals: 'stripe' } },
            ...(id === null ? [] : [{ id: { equals: id } }]),
          ],
        },
      })
    ).docs as RecurringDonation[]
    // An account of another auth collection may share a donor's id.
    const recurring = isDonorAccount(req)
      ? (docs.find(({ status }) => status === 'active') ?? docs[0])
      : undefined
    if (!recurring?.processorReference) {
      throw createRefusalError(
        404,
        'donation.refusals.noRecurringDonation',
        'No recurring donation found for your account.',
      )
    }

    try {
      const stripe = getStripeClient(req.payload)

      // The portal opens on the subscription's own customer, not the
      // account's: a donation begun before the donor had an account keeps the
      // customer its checkout made.
      const { customer } = await stripe.subscriptions.retrieve(
        recurring.processorReference,
      )
      const session = await stripe.billingPortal.sessions.create({
        customer: typeof customer === 'string' ? customer : customer.id,
        locale: getStripePortalLocale(req.payload, locale),
        return_url: `${req.payload.config.serverURL}/${locale}${getDonationOptions(req.payload).accountPath}`,
      })

      return Response.json({ url: session.url })
    } catch (error) {
      req.payload.logger.error({
        ...sanitizeError(error),
        msg: 'recurring-donations/portal: failed to create a Stripe Billing Portal session',
      })

      throw createRefusalError(
        502,
        'donation.refusals.portalNotOpened',
        'Could not open the billing portal. Please try again.',
      )
    }
  },
}
