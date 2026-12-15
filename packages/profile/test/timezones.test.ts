import { describe, expect, it } from 'vitest'

import { normalizeZone, timezones } from '../src/lib/timezones'

describe('a zone the browser names', () => {
  it('is stored as the runtime lists it, so the account’s select takes it', () => {
    const listed = normalizeZone('Asia/Kolkata')
    expect(timezones).toContain(listed)
    expect(normalizeZone('America/Chicago')).toBe('America/Chicago')
    expect(normalizeZone('auto')).toBe('auto')
    expect(normalizeZone('Nowhere/Atlantis')).toBe('Nowhere/Atlantis')
    expect(normalizeZone(null)).toBeNull()
  })

  it('lists UTC, which the runtime resolves but does not list, and its aliases resolve to it', () => {
    expect(timezones).toContain('UTC')
    expect(normalizeZone('UTC')).toBe('UTC')
    expect(normalizeZone('Etc/UTC')).toBe('UTC')
  })
})
