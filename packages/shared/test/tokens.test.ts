import { describe, expect, it } from 'vitest'

import { createToken, hashToken, isSecretEqual } from '../src/payload/tokens'

describe('isSecretEqual', () => {
  it('is true only for the same secret, whatever its length', () => {
    expect(isSecretEqual('Bearer abc', 'Bearer abc')).toBe(true)
    expect(isSecretEqual('Bearer abd', 'Bearer abc')).toBe(false)
    expect(isSecretEqual('Bearer ab', 'Bearer abc')).toBe(false)
    expect(isSecretEqual('', 'Bearer abc')).toBe(false)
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
