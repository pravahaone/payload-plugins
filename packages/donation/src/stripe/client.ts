import type Stripe from 'stripe'

import type { Payload } from 'payload'

import { stripeOf } from '@pravahaone/payload-payment/stripe'

/** The site's Stripe client, from the payment plugin's adapter. */
export const getStripeClient = (payload: Payload): Stripe => stripeOf(payload)
