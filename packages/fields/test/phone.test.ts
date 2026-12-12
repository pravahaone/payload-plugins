import { describe, expect, it } from 'vitest'

import type { FieldHook, TextFieldSingleValidation } from 'payload'

import {
  formatPhoneDisplay,
  INVALID_PHONE_NUMBER,
  normalizePhoneNumber,
  phoneFields,
  phoneNumberField,
} from '../src/phone'
import { enTranslations as en } from '../src/translations/languages/en'
import { esTranslations as es } from '../src/translations/languages/es'

describe('a phone number', () => {
  it('is E.164 however it was written, against the default country without a `+`', () => {
    expect(normalizePhoneNumber('(312) 555-0134', 'US')).toBe('+13125550134')
    expect(normalizePhoneNumber(' +44 20 7946 0958 ', 'US')).toBe(
      '+442079460958',
    )
    expect(normalizePhoneNumber('555', 'US')).toBeUndefined()
    expect(normalizePhoneNumber('', 'US')).toBeUndefined()
  })

  it('reads in international format, or as stored where it does not parse', () => {
    expect(formatPhoneDisplay('+13125550134')).toBe('+1 312 555 0134')
    expect(formatPhoneDisplay('not a number')).toBe('not a number')
  })
})

/** A request read in English, as a page asks. */
const req = {
  t: (key: string) =>
    en['payload-fields'][
      key.split(':')[1] as keyof (typeof en)['payload-fields']
    ],
}

describe('the number field', () => {
  const field = phoneNumberField({ defaultCountry: () => 'US', unique: true })
  const validate = field.validate as TextFieldSingleValidation
  const [toE164] = field.hooks!.beforeChange as FieldHook[]

  it('refuses what is not a number and stores what is as E.164', () => {
    expect(validate('(312) 555-0134', { req } as never)).toBe(true)
    expect(validate('555', { req } as never)).toBe(INVALID_PHONE_NUMBER)
    // The panel reads its own language.
    const inSpanish = {
      t: (key: string) =>
        key.endsWith('invalidPhoneNumber')
          ? es['payload-fields'].invalidPhoneNumber
          : key,
    }
    expect(validate('555', { req: inSpanish } as never)).toBe(
      'Número de teléfono no válido',
    )
    expect(toE164?.({ value: '(312) 555-0134' } as never)).toBe('+13125550134')
    expect(toE164?.({ value: '555' } as never)).toBe('555')
  })

  it('is refused empty where it is required', () => {
    const required = phoneNumberField({
      defaultCountry: () => 'US',
      required: true,
    }).validate as TextFieldSingleValidation
    const options = {
      req: { payload: { config: {} }, t: (key: string) => key },
    }
    expect(required('', { ...options, required: true } as never)).toBe(
      'validation:required',
    )
    expect(validate(undefined, options as never)).toBe(true)
  })

  it('is a claim, indexed, where it is unique', () => {
    expect(field).toMatchObject({ index: true, name: 'number', unique: true })
    expect(phoneNumberField({ defaultCountry: () => 'US' })).not.toHaveProperty(
      'unique',
    )
  })
})

describe('the number with its parts', () => {
  const fields = phoneFields({ defaultCountry: () => 'US' })
  const write = (number: unknown, row: Record<string, unknown> = {}) =>
    Object.fromEntries(
      fields.map((field) => {
        const [hook] = (field.hooks?.beforeChange ?? []) as FieldHook[]
        const siblingData = { ...row, number }
        const value = siblingData[field.name as keyof typeof siblingData]
        return [field.name, hook?.({ siblingData, value } as never)]
      }),
    )

  it('reads the country, the extension and the national number from the number', () => {
    expect(write('(312) 555-0134 ext. 12')).toEqual({
      country: 'US',
      ext: '12',
      nationalNumber: '3125550134',
      number: '+13125550134',
    })
    expect(write('+44 20 7946 0958', { country: 'US' })).toMatchObject({
      country: 'GB',
      nationalNumber: '2079460958',
    })
  })

  it('keeps a typed extension, and holds no parts for what is not a number', () => {
    expect(write('+13125550134', { ext: '7' })).toMatchObject({ ext: '7' })
    expect(write('555', { country: 'US', ext: '7' })).toEqual({
      country: null,
      ext: '7',
      nationalNumber: null,
      number: '555',
    })
  })
})
