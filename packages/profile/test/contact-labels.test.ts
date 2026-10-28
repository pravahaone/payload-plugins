import { describe, expect, it } from 'vitest'

import { addressesField } from '../src/fields/contact-lists'

/** The `label` field's validator of an address row. */
const labelCheck = () => {
  const field = addressesField({
    defaultCountry: 'US',
    google: {},
    maxRows: 5,
  }) as unknown as {
    fields: { fields?: { name?: string; validate?: unknown }[] }[]
  }
  const row = field.fields.find((each) => each.fields)!
  return row.fields!.find((each) => each.name === 'label')!.validate as (
    value: unknown,
    options: unknown,
  ) => string | true
}

describe("an address row's label", () => {
  it('is taken when another row has it in another case or with spaces', () => {
    const check = labelCheck()
    const data = { addresses: [{ label: 'Home' }, { label: ' home ' }] }
    expect(check('Home', { data })).not.toBe(true)
    expect(
      check('Work', {
        data: { addresses: [{ label: 'Home' }, { label: 'Work' }] },
      }),
    ).toBe(true)
    expect(
      check('  ', { data: { addresses: [{ label: '  ' }, { label: '' }] } }),
    ).toBe(true)
  })
})
