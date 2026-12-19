import { describe, expect, it } from 'vitest'

import {
  isKeptPrivate,
  isPrivateRelayAddress,
  PRIVATE_RELAY_DOMAINS,
} from '../src/lib/private-address'

describe("Apple's relay domains", () => {
  it('are the two Apple issues a private address on', () => {
    expect([...PRIVATE_RELAY_DOMAINS].sort()).toEqual([
      'private.icloud.com',
      'privaterelay.appleid.com',
    ])
  })

  it.each(PRIVATE_RELAY_DOMAINS)('hold an address on %s', (domain) => {
    expect(isPrivateRelayAddress(`abc123@${domain}`)).toBe(true)
    expect(isPrivateRelayAddress(`ABC123@${domain.toUpperCase()}`)).toBe(true)
  })

  it("do not hold a person's own iCloud address, or a look-alike", () => {
    expect(isPrivateRelayAddress('someone@icloud.com')).toBe(false)
    expect(isPrivateRelayAddress('someone@notprivate.icloud.com')).toBe(false)
    expect(isPrivateRelayAddress('private.icloud.com@example.org')).toBe(false)
  })
})

describe('whether a member keeps an address private', () => {
  it("is what Apple's claim says, as a Boolean or as text", () => {
    expect(isKeptPrivate(true, 'someone@example.org')).toBe(true)
    expect(isKeptPrivate('true', 'someone@example.org')).toBe(true)
    expect(isKeptPrivate(false, 'abc@privaterelay.appleid.com')).toBe(false)
    expect(isKeptPrivate('false', 'abc@private.icloud.com')).toBe(false)
  })

  it("is read from the address's domain where Apple sends no claim", () => {
    expect(isKeptPrivate(undefined, 'abc@private.icloud.com')).toBe(true)
    expect(isKeptPrivate(undefined, 'someone@icloud.com')).toBe(false)
  })
})
