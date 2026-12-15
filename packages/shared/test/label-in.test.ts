import { describe, expect, it } from 'vitest'

import { labelIn } from '../src'

const LABEL = { en: 'Standard post', es: 'Correo ordinario' }

describe('a label a config gives, in one locale', () => {
  it('is a string the same in every locale', () => {
    expect(labelIn('Post', 'es', 'en')).toBe('Post')
  })

  it('is the locale’s own where the record has it', () => {
    expect(labelIn(LABEL, 'es', 'en')).toBe('Correo ordinario')
  })

  it('is the default locale’s where the record lacks the locale, or it is empty', () => {
    expect(labelIn(LABEL, 'fr', 'en')).toBe('Standard post')
    expect(labelIn({ en: 'Standard post', es: ' ' }, 'es', 'en')).toBe(
      'Standard post',
    )
    expect(labelIn(LABEL, undefined, 'es')).toBe('Correo ordinario')
  })

  it('is the first value there is where neither has one', () => {
    expect(labelIn({ es: 'Correo' }, 'fr', 'en')).toBe('Correo')
    expect(labelIn({}, 'fr', 'en')).toBe('')
  })
})
