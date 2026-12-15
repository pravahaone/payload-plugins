import type { Field } from 'payload'

import { addressFields } from '@pravahaone/payload-fields/address'

/**
 * The address fields of an order and of the transaction that pays for it:
 * the fields plugin's postal address with a recipient, checked against its
 * country's rules, with `country` as the default country.
 */
export const orderAddressFields = (country: string): Field[] =>
  addressFields({ defaultCountry: () => country, recipient: true })
