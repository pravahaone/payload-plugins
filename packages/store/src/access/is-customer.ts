import type { FieldAccess } from 'payload'

import { storeOptions } from '../options'

/**
 * Whether a new address is the requesting person's own. The ecommerce
 * plugin's addresses collection asks in a `beforeChange` hook, to set
 * `customer` to whoever is signed in; without it a customer's own address
 * never gains an owner and stays invisible to them under the owner-only
 * read rule. There is no customer role: every member is a customer, staff
 * included when they shop. The one exception is whoever keeps the store's
 * rules (`store.manageStoreSettings`) saying whose address it is, from the admin panel.
 */
export const isCustomerFieldLevel: FieldAccess = ({ data, req }) =>
  Boolean(req.user) &&
  !(
    storeOptions(req.payload.config).access.manageStoreSettings({ req }) ===
      true && Boolean((data as { customer?: unknown })?.customer)
  )
