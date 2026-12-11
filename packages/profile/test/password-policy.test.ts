import { hashPassword as betterAuthHash } from 'better-auth/crypto'
import { isPasswordCompromised } from 'better-auth/plugins'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  hashPassword,
  needsRehash,
  verifyPassword,
} from '../src/auth/password-hash'
import { refusesPassword } from '../src/auth/password-policy'

vi.mock('better-auth/plugins', async (importOriginal) => ({
  ...(await importOriginal<typeof import('better-auth/plugins')>()),
  isPasswordCompromised: vi.fn(),
}))

const compromised = vi.mocked(isPasswordCompromised)

beforeEach(() => {
  compromised.mockReset()
})

describe('a new password', () => {
  it('is refused when it is common, whatever its case', async () => {
    const failed = vi.fn()
    expect(await refusesPassword('1Q2W3E4R5T6Y7U8I9O0P', false, failed)).toBe(
      true,
    )
    expect(compromised).not.toHaveBeenCalled()
  })

  it('asks the breached-password service only when the site turns it on', async () => {
    compromised.mockResolvedValue(true)
    const failed = vi.fn()
    expect(await refusesPassword('river-bank-lantern-42', false, failed)).toBe(
      false,
    )
    expect(compromised).not.toHaveBeenCalled()
    expect(await refusesPassword('river-bank-lantern-42', true, failed)).toBe(
      true,
    )
  })

  it('is accepted, and the failure passed on, when the service cannot be reached', async () => {
    compromised.mockRejectedValue(new Error('offline'))
    const failed = vi.fn()
    expect(await refusesPassword('river-bank-lantern-42', true, failed)).toBe(
      false,
    )
    expect(failed).toHaveBeenCalledWith(expect.any(Error))
  })
})

describe('a password hash', () => {
  it('carries its cost and verifies only its own password', async () => {
    const hash = await hashPassword('river-bank-lantern-42')
    expect(hash).toMatch(/^scrypt\$65536\$8\$2\$[0-9a-f]{32}\$[0-9a-f]{128}$/)
    expect(needsRehash(hash)).toBe(false)
    expect(
      await verifyPassword({ hash, password: 'river-bank-lantern-42' }),
    ).toBe(true)
    expect(
      await verifyPassword({ hash, password: 'river-bank-lantern-43' }),
    ).toBe(false)
  }, 30_000)

  it('made by Better Auth’s own hasher still verifies, and is due a new one', async () => {
    const hash = await betterAuthHash('short-pass1')
    expect(needsRehash(hash)).toBe(true)
    expect(await verifyPassword({ hash, password: 'short-pass1' })).toBe(true)
    expect(await verifyPassword({ hash, password: 'short-pass2' })).toBe(false)
  }, 30_000)
})
