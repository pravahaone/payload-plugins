import type { Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { chargeableAmount } from '@pravahaone/payload-payment'

/**
 * The name of an ecommerce plugin price field, one per currency, which ends
 * in the currency's code.
 */
const PRICE = /^priceIn([A-Z]{3})$/

/**
 * Returns the ecommerce plugin's fields with each price held to a whole
 * number of the currency's smallest unit that Stripe charges (whole krónur
 * in ISK), not below zero: a spreadsheet's "19.99" is refused at import
 * rather than making the product impossible to buy.
 */
export const addWholePriceValidation = (fields: Field[]): Field[] =>
  fields.map((field) => {
    const code =
      fieldAffectsData(field) && field.type === 'number'
        ? PRICE.exec(field.name)?.[1]
        : undefined
    if (code) {
      return { ...field, min: 0, validate: chargeableAmount(code) } as Field
    }
    if (fieldHasSubFields(field)) {
      return {
        ...field,
        fields: addWholePriceValidation(field.fields),
      } as Field
    }
    return field
  })
