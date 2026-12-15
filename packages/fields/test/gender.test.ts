import { describe, expect, it } from 'vitest'

import {
  requireValidGenders,
  GENDER_OPTIONS,
  getGenderLabel,
} from '../src/gender'

describe('the genders a site offers', () => {
  it('are the built-in four where the site sets none', () => {
    expect(requireValidGenders().map(({ value }) => value)).toEqual([
      'female',
      'male',
      'other',
      'prefer-not-to-say',
    ])
  })

  it('refuses an empty list, a bad or repeated code and an empty label', () => {
    expect(() => requireValidGenders([])).toThrow(/genders/)
    expect(() =>
      requireValidGenders([{ label: 'X', value: 'Not A Code' }]),
    ).toThrow(/genders/)
    expect(() =>
      requireValidGenders([
        { label: 'A', value: 'a' },
        { label: 'B', value: 'a' },
      ]),
    ).toThrow(/twice/)
    expect(() =>
      requireValidGenders([{ label: { en: ' ' }, value: 'a' }]),
    ).toThrow(/genders/)
  })

  it('are labeled in the language asked, else English', () => {
    const [female] = GENDER_OPTIONS
    expect(getGenderLabel(female!, 'es')).toBe('Femenino')
    expect(getGenderLabel(female!, 'fr')).toBe('Female')
    expect(
      getGenderLabel({ label: 'Nonbinary', value: 'nonbinary' }, 'es'),
    ).toBe('Nonbinary')
  })
})
