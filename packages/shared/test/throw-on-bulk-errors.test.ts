import { describe, expect, it } from 'vitest'

import { throwOnBulkErrors } from '../src/payload/throw-on-bulk-errors'

describe('throwOnBulkErrors', () => {
  it('passes a result with no failed document through', () => {
    const result = { docs: [{ id: 1 }], errors: [] }
    expect(throwOnBulkErrors(result)).toBe(result)
  })

  it('throws, naming each failure, when any document failed', () => {
    expect(() =>
      throwOnBulkErrors({
        docs: [],
        errors: [{ id: 1, message: 'locked' }],
      }),
    ).toThrow('1 document(s) failed: locked')
  })
})
