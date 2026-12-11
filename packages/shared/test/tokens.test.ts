import { describe, expect, it } from 'vitest'

import { createToken, hashToken, safeEqual } from '../src/payload/tokens'

describe('safeEqual', () => {
  it('is true only for the same secret, whatever its length', () => {
    expect(safeEqual('Bearer abc', 'Bearer abc')).toBe(true)
    expect(safeEqual('Bearer abd', 'Bearer abc')).toBe(false)
    expect(safeEqual('Bearer ab', 'Bearer abc')).toBe(false)
    expect(safeEqual('', 'Bearer abc')).toBe(false)
  })
})

describe('hashToken', () => {
  it('stores neither the token nor anything that varies between calls', () => {
    const token = createToken()
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(token)).toBe(hashToken(token))
    expect(hashToken(token)).not.toContain(token)
    expect(hashToken(createToken())).not.toBe(hashToken(token))
  })
})
