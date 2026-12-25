import { describe, expect, it } from 'vitest'

import { addressesField, phonesField } from '../src/fields/contact-lists'
import {
  ADDRESS_FIELD_SENTENCES,
  PHONE_FIELD_SENTENCES,
} from '../src/lib/field-sentences'
import { enTranslations } from '../src/translations/languages/en'
import { esTranslations } from '../src/translations/languages/es'

type Strings = Record<string, string>

/** A translator over one language's `profile` strings, as `req.t` is. */
const reading = (strings: Strings) => ({
  t: (key: string) => strings[key.replace(/^profile:/, '')] ?? key,
})
const english = reading(enTranslations.profile as Strings)
const spanish = reading(esTranslations.profile as Strings)

type Validate = (value: unknown, options: unknown) => string | true

/** The validator of a field in a list's row. */
const getValidator = (list: unknown, name: string): Validate => {
  const rows = (list as { fields: { fields?: { name?: string }[] }[] }).fields
  const field = rows
    .flatMap((row) => row.fields ?? [])
    .find((each) => each.name === name) as { validate: Validate }
  return field.validate
}

const addresses = addressesField({
  defaultCountry: 'US',
  google: {},
  maxRows: 5,
})
const phones = phonesField({
  defaultCountry: 'US',
  maxRows: 5,
  verificationAccess: () => false,
})

describe("an address row's label", () => {
  it('is taken when another row has it in another case or with spaces', () => {
    const check = getValidator(addresses, 'label')
    const data = { addresses: [{ label: 'Home' }, { label: ' home ' }] }
    expect(check('Home', { data, req: english })).toBe(
      ADDRESS_FIELD_SENTENCES.labelTaken,
    )
    expect(
      check('Work', {
        data: { addresses: [{ label: 'Home' }, { label: 'Work' }] },
        req: english,
      }),
    ).toBe(true)
    expect(
      check('  ', {
        data: { addresses: [{ label: '  ' }, { label: '' }] },
        req: english,
      }),
    ).toBe(true)
  })
})

describe("a contact list's refusals", () => {
  it('are the page’s sentences in English, and the panel’s own language otherwise', () => {
    const twoPrimary = { addresses: [{ isPrimary: true }, { isPrimary: true }] }
    const addressPrimary = getValidator(addresses, 'isPrimary')
    expect(addressPrimary(true, { data: twoPrimary, req: english })).toBe(
      ADDRESS_FIELD_SENTENCES.onePrimary,
    )
    const phonePrimary = getValidator(phones, 'isPrimary')
    expect(
      phonePrimary(true, { data: {}, req: english, siblingData: {} }),
    ).toBe(PHONE_FIELD_SENTENCES.primaryNeedsVerified)
    expect(
      phonePrimary(true, {
        data: { phones: [{ isPrimary: true }, { isPrimary: true }] },
        req: english,
        siblingData: { verified: true },
      }),
    ).toBe(PHONE_FIELD_SENTENCES.onePrimary)
    expect(
      getValidator(phones, 'label')('Home', {
        data: { phones: [{ label: 'Home' }, { label: 'home' }] },
        req: spanish,
      }),
    ).toBe('La etiqueta debe ser única')
  })
})

describe('the record of a consent to text messages', () => {
  it('is labeled in the language of the panel', () => {
    const rows = (phones as { fields: { fields?: unknown[]; name?: string }[] })
      .fields
    const consent = rows.find(({ name }) => name === 'smsConsent')!
    const labels = (consent.fields as { label?: unknown }[]).map(({ label }) =>
      [english, spanish].map((language) =>
        typeof label === 'function' ? label(language) : label,
      ),
    )
    expect(labels).toEqual([
      ['Agreed', 'Aceptado'],
      ['Agreed on', 'Aceptado el'],
      ['Language', 'Idioma'],
      ['Words shown', 'Texto mostrado'],
    ])
  })
})
