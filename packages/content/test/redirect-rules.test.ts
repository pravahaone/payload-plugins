import { describe, expect, it } from 'vitest'

import { normalizeFrom, removeLocalePrefix } from '../src/redirects/rules'

const locales = ['en', 'es']

describe('a rule’s from', () => {
  it('is stored with one leading slash, no trailing one, no query and no locale', () => {
    expect(normalizeFrom('/en/visit', locales)).toBe('/visit')
    expect(normalizeFrom('es/visita/', locales)).toBe('/visita')
    expect(normalizeFrom('/visit?utm=x', locales)).toBe('/visit')
    expect(normalizeFrom('//centers//north', locales)).toBe('/centers/north')
    expect(normalizeFrom('/en', locales)).toBe('/')
    expect(normalizeFrom('/', locales)).toBe('/')
  })

  it('keeps a first segment that is not a locale', () => {
    expect(normalizeFrom('/english/visit', locales)).toBe('/english/visit')
    expect(normalizeFrom('/enroll', locales)).toBe('/enroll')
  })
})

describe('the path a request is for', () => {
  it('is the served URL without its locale', () => {
    expect(removeLocalePrefix('/en/visit', 'en')).toBe('/visit')
    expect(removeLocalePrefix('/es/centers/north', 'es')).toBe('/centers/north')
    expect(removeLocalePrefix('/en', 'en')).toBe('/')
    expect(removeLocalePrefix('/enroll', 'en')).toBe('/enroll')
  })
})
