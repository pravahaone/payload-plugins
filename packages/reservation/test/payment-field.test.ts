import { describe, expect, it } from 'vitest'

import type { Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { manageBookingsFieldLevel } from '../src/access/predicates'
import { paymentField } from '../src/fields/payment'

/** The group's sub-fields, those inside its rows and collapsibles included. */
const flat = (fields: Field[]): Field[] =>
  fields.flatMap((field) =>
    fieldAffectsData(field) || !fieldHasSubFields(field)
      ? [field]
      : flat(field.fields),
  )

describe('a booking’s payment', () => {
  const payment = paymentField({ currency: 'usd', users: 'users' })
  const subFields = flat(fieldHasSubFields(payment) ? payment.fields : [])

  it.each(['settlement', 'currency'])(
    'keeps its %s from the booking’s owner, as it keeps the amounts',
    (name) => {
      const field = subFields.find(
        (sub) => fieldAffectsData(sub) && sub.name === name,
      )
      expect(field && 'access' in field && field.access?.update).toBe(
        manageBookingsFieldLevel,
      )
    },
  )
})
