import { describe, expect, it } from 'vitest'

import { canonicalZone, timezones } from '../src/lib/timezones'

describe('a zone the browser names', () => {
  it('is stored as the runtime lists it, so the account’s select takes it', () => {
    const listed = canonicalZone('Asia/Kolkata')
    expect(timezones).toContain(listed)
    expect(canonicalZone('America/Chicago')).toBe('America/Chicago')
    expect(canonicalZone('auto')).toBe('auto')
    expect(canonicalZone('Nowhere/Atlantis')).toBe('Nowhere/Atlantis')
    expect(canonicalZone(null)).toBeNull()
  })

  it('lists UTC, which the runtime resolves but does not list, and its aliases resolve to it', () => {
    expect(timezones).toContain('UTC')
    expect(canonicalZone('UTC')).toBe('UTC')
    expect(canonicalZone('Etc/UTC')).toBe('UTC')
  })
})
