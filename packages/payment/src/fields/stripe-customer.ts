import type { Field } from 'payload'

import { canFieldLevel } from '../access'
import { tr } from '../translations/labels'

/**
 * The `stripeCustomerId` field on the app's auth collection: the account's
 * Stripe customer id, created by `ensureStripeCustomer` on the first need and
 * shared by every plugin that charges. It holds an identifier, never card
 * data.
 */
export const stripeCustomerField = (): Field => ({
  name: 'stripeCustomerId',
  type: 'text',
  // One account per Stripe customer: a webhook finds the account by it.
  unique: true,
  access: {
    read: canFieldLevel('reconcilePayments'),
    // Never the account's to give: a forged id would open another's portal.
    create: () => false,
    update: () => false,
  },
  admin: {
    description: tr('payment:stripeCustomerDescription'),
    readOnly: true,
  },
  custom: { excludeFromRecordsRegistry: true },
})
