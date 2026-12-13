import { describe, expect, it } from 'vitest'

import { shippedFor } from '../src'

const SHIPPED = { en: 'English', es: 'Spanish', 'pt-BR': 'Brazilian' }

describe("a package's words for a site's language", () => {
  it('are those shipped under its exact code', () => {
    expect(shippedFor(SHIPPED, 'es')).toBe('Spanish')
    expect(shippedFor(SHIPPED, 'pt-BR')).toBe('Brazilian')
  })

  it("are the language's where the code also names a region", () => {
    expect(shippedFor(SHIPPED, 'es-MX')).toBe('Spanish')
    expect(shippedFor(SHIPPED, 'es-419')).toBe('Spanish')
  })

  it('are English where the language is not shipped', () => {
    expect(shippedFor(SHIPPED, 'ja')).toBe('English')
    expect(shippedFor(SHIPPED, 'pt-PT')).toBe('English')
  })
})
