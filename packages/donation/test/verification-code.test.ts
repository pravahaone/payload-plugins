import { describe, expect, it } from 'vitest'

import {
  computeAnnualLetterVerificationCode,
  computeDonationVerificationCode,
  parseVerificationCode,
  verifyAnnualLetterCode,
  verifyDonationCode,
} from '../src/server/verification-code'

const DONATION_ID = '01a0ae05-e7ae-73dc-9e7b-f717b771a5ca'
const DONOR_ID = '01a0ae05-e5e8-7216-ae3f-eba4321e051f'

const SECRET = 'test-secret'

describe('verification codes', () => {
  it('parses what it computes and verifies the tag against the real id', () => {
    const code = computeDonationVerificationCode(SECRET, DONATION_ID)
    const parsed = parseVerificationCode(code.toLowerCase())
    expect(parsed?.type).toBe('donation')
    expect(verifyDonationCode(SECRET, parsed!.tag, DONATION_ID)).toBe(true)
    expect(verifyDonationCode(SECRET, parsed!.tag, DONOR_ID)).toBe(false)
  })

  it('carries the year of an annual letter', () => {
    const code = computeAnnualLetterVerificationCode(SECRET, DONOR_ID, 2026)
    const parsed = parseVerificationCode(code)
    expect(parsed).toMatchObject({ type: 'annual', year: 2026 })
    expect(verifyAnnualLetterCode(SECRET, parsed!.tag, DONOR_ID, 2026)).toBe(
      true,
    )
    expect(verifyAnnualLetterCode(SECRET, parsed!.tag, DONOR_ID, 2025)).toBe(
      false,
    )
  })

  it('proves the legal entity an annual letter is from, without spelling it', () => {
    const plain = computeAnnualLetterVerificationCode(SECRET, DONOR_ID, 2026)
    const trust = computeAnnualLetterVerificationCode(
      SECRET,
      DONOR_ID,
      2026,
      'ent-1',
    )
    const foundation = computeAnnualLetterVerificationCode(
      SECRET,
      DONOR_ID,
      2026,
      'ent-2',
    )
    expect(new Set([plain, trust, foundation]).size).toBe(3)
    expect(trust.length).toBe(plain.length)
    const { tag } = parseVerificationCode(trust)!
    expect(verifyAnnualLetterCode(SECRET, tag, DONOR_ID, 2026, 'ent-1')).toBe(
      true,
    )
    expect(verifyAnnualLetterCode(SECRET, tag, DONOR_ID, 2026, 'ent-2')).toBe(
      false,
    )
    expect(verifyAnnualLetterCode(SECRET, tag, DONOR_ID, 2026)).toBe(false)
  })

  it('never carries the real id', () => {
    const code = computeDonationVerificationCode(SECRET, DONATION_ID)
    expect(code).not.toContain(
      DONATION_ID.replace(/-/g, '').slice(0, 8).toUpperCase(),
    )
    expect(parseVerificationCode('DON-not-a-code')).toBeNull()
  })

  it('changes with the secret, so a code from another app fails', () => {
    const code = computeDonationVerificationCode(SECRET, DONATION_ID)
    const parsed = parseVerificationCode(code)
    expect(verifyDonationCode('another-secret', parsed!.tag, DONATION_ID)).toBe(
      false,
    )
  })
})

describe("a code's tag", () => {
  it('is the one this server has always issued', () => {
    expect(computeDonationVerificationCode('s3cret', 'a1b2')).toMatch(
      /-D1BD9E3650$/,
    )
  })
})
