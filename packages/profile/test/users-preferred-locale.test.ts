import { describe, expect, it } from 'vitest'

import type { Field } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { createUsersCollection } from '../src/users/base'

/** Returns the named field, wherever rows and groups put it. */
const findField = (fields: Field[], name: string): Field | undefined =>
  fields
    .map((field) =>
      fieldAffectsData(field) && field.name === name
        ? field
        : fieldHasSubFields(field)
          ? findField(field.fields, name)
          : undefined,
    )
    .find(Boolean)

describe('the account’s language in the admin panel', () => {
  // It is the language of the account's mail, not of the pages it reads.
  it('says nothing of browsing the site', () => {
    const field = findField(
      createUsersCollection(['en', 'es']).fields,
      'preferredLocale',
    )
    expect(field).toBeDefined()
    expect({ ...field?.admin }).not.toHaveProperty('description')
  })
})
