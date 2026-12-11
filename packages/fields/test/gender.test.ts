import { describe, expect, it } from 'vitest'

import { checkedGenders, GENDER_OPTIONS, genderLabel } from '../src/gender'

describe('the genders a site offers', () => {
  it('are the built-in four where the site sets none', () => {
    expect(checkedGenders().map(({ value }) => value)).toEqual([
      'female',
      'male',
      'other',
      'prefer-not-to-say',
    ])
  })

  it('refuses an empty list, a bad or repeated code and an empty label', () => {
    expect(() => checkedGenders([])).toThrow(/genders/)
    expect(() => checkedGenders([{ label: 'X', value: 'Not A Code' }])).toThrow(
      /genders/,
    )
    expect(() =>
      checkedGenders([
        { label: 'A', value: 'a' },
        { label: 'B', value: 'a' },
      ]),
    ).toThrow(/twice/)
    expect(() => checkedGenders([{ label: { en: ' ' }, value: 'a' }])).toThrow(
      /genders/,
    )
  })

  it('are labeled in the language asked, else English', () => {
    const [female] = GENDER_OPTIONS
    expect(genderLabel(female!, 'es')).toBe('Femenino')
    expect(genderLabel(female!, 'fr')).toBe('Female')
    expect(genderLabel({ label: 'Nonbinary', value: 'nonbinary' }, 'es')).toBe(
      'Nonbinary',
    )
  })
})
