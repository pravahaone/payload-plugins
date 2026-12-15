import { describe, expect, it } from 'vitest'

import { getLocalizedLabel } from '../src'

const LABEL = { en: 'Standard post', es: 'Correo ordinario' }

describe('a label a config gives, in one locale', () => {
  it('is a string the same in every locale', () => {
    expect(getLocalizedLabel('Post', 'es', 'en')).toBe('Post')
  })

  it('is the locale’s own where the record has it', () => {
    expect(getLocalizedLabel(LABEL, 'es', 'en')).toBe('Correo ordinario')
  })

  it('is the default locale’s where the record lacks the locale, or it is empty', () => {
    expect(getLocalizedLabel(LABEL, 'fr', 'en')).toBe('Standard post')
    expect(
      getLocalizedLabel({ en: 'Standard post', es: ' ' }, 'es', 'en'),
    ).toBe('Standard post')
    expect(getLocalizedLabel(LABEL, undefined, 'es')).toBe('Correo ordinario')
  })

  it('is the first value there is where neither has one', () => {
    expect(getLocalizedLabel({ es: 'Correo' }, 'fr', 'en')).toBe('Correo')
    expect(getLocalizedLabel({}, 'fr', 'en')).toBe('')
  })
})
