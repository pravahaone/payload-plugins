import type { Payload, PayloadRequest } from 'payload'

import { getPaymentOptions } from '../options'
import { getStripeClient } from './client'

type Account = {
  email?: null | string
  id: number | string
  name?: null | string
  publicId?: null | string
  stripeCustomerId?: null | string
}

/**
 * Returns the account's Stripe customer id, creating the customer on the
 * first need and storing it on the account, so a donation, a registration
 * and a stay share one customer and a card saved for one is there for the
 * others. The creation is idempotent on the account's public id, so two
 * plugins needing it at once get the same customer. Stripe sees the public
 * id, never the internal one.
 */
export const ensureStripeCustomer = async ({
  payload,
  req,
  user,
}: {
  payload: Payload
  req?: PayloadRequest
  user: Account
}): Promise<string> => {
  if (user.stripeCustomerId) return user.stripeCustomerId

  const stripe = getStripeClient(payload)
  const customer = await stripe.customers.create(
    {
      email: user.email ?? undefined,
      metadata: { userPublicId: user.publicId ?? '' },
      name: user.name ?? undefined,
    },
    // shortcut: a publicId is not unique, so two accounts sharing one inside
    // Stripe's 24-hour key window share a customer.
    user.publicId ? { idempotencyKey: `customer-${user.publicId}` } : {},
  )
  await payload.update({
    collection: getPaymentOptions(payload).slugMap.users,
    id: user.id,
    data: { stripeCustomerId: customer.id },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return customer.id
}

/**
 * Records a Stripe customer another flow created for the account, when the
 * account has none yet: a Checkout session in payment mode creates one
 * when the app lets it.
 */
export const linkStripeCustomer = async ({
  customerId,
  payload,
  req,
  userId,
}: {
  customerId: string
  payload: Payload
  req?: PayloadRequest
  userId: number | string
}): Promise<void> => {
  const { users } = getPaymentOptions(payload).slugMap
  const user = await payload.findByID({
    collection: users,
    id: userId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if ((user as Account).stripeCustomerId) return
  await payload.update({
    collection: users,
    id: userId,
    data: { stripeCustomerId: customerId },
    depth: 0,
    overrideAccess: true,
    req,
  })
}
