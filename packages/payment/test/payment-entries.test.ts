import { describe, expect, it } from 'vitest'

import type { Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { paymentEntriesField } from '../src/fields/payment-entries'

/** A named field anywhere under `field`, depth first. */
const find = (field: Field, name: string): Field | undefined => {
  if (fieldAffectsData(field) && field.name === name) return field
  if (!fieldHasSubFields(field)) return undefined
  for (const child of field.fields) {
    const found = find(child, name)
    if (found) return found
  }
  return undefined
}

describe('the ledger of a booking or an order', () => {
  it('names who entered a row in the app’s own users collection', () => {
    const field = paymentEntriesField({
      internalRead: () => true,
      update: () => true,
      users: 'accounts',
    } as never)
    expect(find(field, 'enteredBy')).toMatchObject({ relationTo: 'accounts' })
  })
})
