import type { NumberField } from 'payload'

import type { WeightUnit } from '../options'
import { translateWithValues, getWeightUnitKey } from '../translations/labels'

/**
 * How much an item weighs, in the store's unit, which is what prices its
 * shipping: the cart's weight is the sum of its items' weights by
 * quantity, packaging ignored. Required on a product; a variant may carry
 * its own to override it.
 */
export const weightField = ({
  overrides = false,
  required = false,
  unit,
}: {
  /**
   * Whether the field is a variant's, whose weight stands in for its
   * product's when set.
   * @default false
   */
  overrides?: boolean
  required?: boolean
  unit: WeightUnit
}): NumberField => ({
  name: 'weight',
  type: 'number',
  min: 0,
  required,
  admin: {
    description: translateWithValues(
      overrides
        ? 'store:weight.overridesDescription'
        : 'store:weight.description',
      { unit: getWeightUnitKey(unit) },
    ),
  },
})
