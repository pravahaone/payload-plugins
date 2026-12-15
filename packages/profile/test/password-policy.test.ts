import { hashPassword as betterAuthHash } from 'better-auth/crypto'
import { isPasswordCompromised } from 'better-auth/plugins'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  hashPassword,
  needsRehash,
  verifyPassword,
} from '../src/auth/password-hash'
import {
  PASSWORD_CHECK_TIMEOUT_MS,
  getPasswordRefusalCode,
} from '../src/auth/password-policy'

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
    expect(
      await getPasswordRefusalCode('1Q2W3E4R5T6Y7U8I9O0P', false, failed),
    ).toBe('PASSWORD_COMPROMISED')
    expect(compromised).not.toHaveBeenCalled()
  })

  it('is refused when common before the breached-password service is asked', async () => {
    compromised.mockRejectedValue(new Error('offline'))
    const failed = vi.fn()
    expect(
      await getPasswordRefusalCode('1q2w3e4r5t6y7u8i9o0p', true, failed),
    ).toBe('PASSWORD_COMPROMISED')
    expect(compromised).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
  })

  it('asks the breached-password service only when the site turns it on', async () => {
    compromised.mockResolvedValue(true)
    const failed = vi.fn()
    expect(
      await getPasswordRefusalCode('river-bank-lantern-42', false, failed),
    ).toBeUndefined()
    expect(compromised).not.toHaveBeenCalled()
    expect(
      await getPasswordRefusalCode('river-bank-lantern-42', true, failed),
    ).toBe('PASSWORD_COMPROMISED')
    expect(
      await getPasswordRefusalCode(
        'river-bank-lantern-42',
        'bestEffort',
        failed,
      ),
    ).toBe('PASSWORD_COMPROMISED')
  })

  it('is accepted when the service does not know it', async () => {
    compromised.mockResolvedValue(false)
    const failed = vi.fn()
    expect(
      await getPasswordRefusalCode('river-bank-lantern-42', true, failed),
    ).toBeUndefined()
    expect(failed).not.toHaveBeenCalled()
  })

  it('is refused as not checked, and the failure passed on, when the service cannot be reached', async () => {
    compromised.mockRejectedValue(new Error('offline'))
    const failed = vi.fn()
    expect(
      await getPasswordRefusalCode('river-bank-lantern-42', true, failed),
    ).toBe('PASSWORD_CHECK_UNAVAILABLE')
    expect(failed).toHaveBeenCalledWith(expect.any(Error))
  })

  it('is accepted on a best-effort check, and the failure passed on, when the service cannot be reached', async () => {
    compromised.mockRejectedValue(new Error('offline'))
    const failed = vi.fn()
    expect(
      await getPasswordRefusalCode(
        'river-bank-lantern-42',
        'bestEffort',
        failed,
      ),
    ).toBeUndefined()
    expect(failed).toHaveBeenCalledWith(expect.any(Error))
  })

  describe('when the service does not answer', () => {
    beforeEach(() => {
      vi.useFakeTimers()
      compromised.mockReturnValue(new Promise<boolean>(() => {}))
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    /** The answer once `ms` have passed, or `'pending'` before it comes. */
    const answerAfter = async (
      breached: boolean | 'bestEffort',
      failed: (error: unknown) => void,
      ms: number,
    ) => {
      let answer: unknown = 'pending'
      void getPasswordRefusalCode(
        'river-bank-lantern-42',
        breached,
        failed,
      ).then((refusal) => {
        answer = refusal
      })
      await vi.advanceTimersByTimeAsync(ms)
      return answer
    }

    it('waits up to the time limit, then refuses the password as not checked', async () => {
      const failed = vi.fn()
      expect(
        await answerAfter(true, failed, PASSWORD_CHECK_TIMEOUT_MS - 1),
      ).toBe('pending')
      expect(await answerAfter(true, failed, PASSWORD_CHECK_TIMEOUT_MS)).toBe(
        'PASSWORD_CHECK_UNAVAILABLE',
      )
      expect(failed).toHaveBeenCalledWith(expect.any(Error))
    })

    it('accepts the password on a best-effort check once the time limit passes', async () => {
      const failed = vi.fn()
      expect(
        await answerAfter('bestEffort', failed, PASSWORD_CHECK_TIMEOUT_MS),
      ).toBeUndefined()
      expect(failed).toHaveBeenCalledWith(expect.any(Error))
    })

    it('is a few seconds', () => {
      expect(PASSWORD_CHECK_TIMEOUT_MS).toBeGreaterThanOrEqual(2_000)
      expect(PASSWORD_CHECK_TIMEOUT_MS).toBeLessThanOrEqual(10_000)
    })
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
