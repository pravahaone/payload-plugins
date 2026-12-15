import { describe, expect, it } from 'vitest'

import { getForLocale } from '../src'

const SHIPPED = { en: 'English', es: 'Spanish', 'pt-BR': 'Brazilian' }

describe("a package's words for a site's language", () => {
  it('are those shipped under its exact code', () => {
    expect(getForLocale(SHIPPED, 'es')).toBe('Spanish')
    expect(getForLocale(SHIPPED, 'pt-BR')).toBe('Brazilian')
  })

  it("are the language's where the code also names a region", () => {
    expect(getForLocale(SHIPPED, 'es-MX')).toBe('Spanish')
    expect(getForLocale(SHIPPED, 'es-419')).toBe('Spanish')
  })

  it('are English where the language is not shipped', () => {
    expect(getForLocale(SHIPPED, 'ja')).toBe('English')
    expect(getForLocale(SHIPPED, 'pt-PT')).toBe('English')
  })
})
