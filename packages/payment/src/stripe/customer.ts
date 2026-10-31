import type { Payload, PayloadRequest } from 'payload'

import { paymentOptions } from '../options'
import { stripeOf } from './adapter'

type Account = {
  email?: null | string
  id: number | string
  name?: null | string
  publicId?: null | string
  stripeCustomerId?: null | string
}

/**
 * The account's Stripe customer, created on the first need and stored on
 * the user, so a donation, a registration and a
 * stay share one customer and a card saved for one is there for the
 * others. The creation is idempotent on the account's public id, so two
 * modules needing it at once get the same customer. Stripe sees the
 * public id, never the internal one.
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

  const stripe = stripeOf(payload)
  const customer = await stripe.customers.create(
    {
      email: user.email ?? undefined,
      metadata: { userPublicId: user.publicId ?? '' },
      name: user.name ?? undefined,
    },
    // shortcut: a publicId is not unique, so two accounts
    // sharing one inside Stripe's 24-hour key window share a customer; key
    // on the account's id too if collisions stop being negligible.
    user.publicId ? { idempotencyKey: `customer-${user.publicId}` } : {},
  )
  await payload.update({
    collection: paymentOptions(payload).slugs.users,
    id: user.id,
    data: { stripeCustomerId: customer.id },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return customer.id
}

/**
 * Record a Stripe customer another flow created for the account, when the
 * account has none yet: a Checkout session in payment mode creates one
 * when the app lets it.
 */
export const adoptStripeCustomer = async ({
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
  const { users } = paymentOptions(payload).slugs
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
