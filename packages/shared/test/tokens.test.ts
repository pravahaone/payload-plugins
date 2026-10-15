import { describe, expect, it } from 'vitest'

import { safeEqual } from '../src/payload/tokens'

describe('safeEqual', () => {
  it('is true only for the same secret, whatever its length', () => {
    expect(safeEqual('Bearer abc', 'Bearer abc')).toBe(true)
    expect(safeEqual('Bearer abd', 'Bearer abc')).toBe(false)
    expect(safeEqual('Bearer ab', 'Bearer abc')).toBe(false)
    expect(safeEqual('', 'Bearer abc')).toBe(false)
  })
})
