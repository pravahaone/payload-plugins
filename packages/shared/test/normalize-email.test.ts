import { describe, expect, it } from 'vitest'

import { normalizeEmail } from '../src'

describe('the same email address', () => {
  it('is the address trimmed and in lower case, however it was typed', () => {
    expect(normalizeEmail('  Ada@Example.ORG ')).toBe('ada@example.org')
    expect(normalizeEmail('ada@example.org')).toBe('ada@example.org')
  })
})
