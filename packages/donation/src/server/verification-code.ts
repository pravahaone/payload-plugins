import { createHmac } from 'node:crypto'

import { derivePublicId, safeEqual } from '@pravahaone/shared/payload'

/*
 * A code proves this server issued a receipt or a letter: an HMAC
 * keyed from `payload.secret`, truncated, over the stable identity and never
 * an amount or a date. The tag covers the real id behind the `publicId` it
 * shows, so a collision cannot validate the wrong record.
 */

const VERIFICATION_HMAC_INFO = 'pravaha:donation-letter-verification:v1'

/** Hex, uppercased, 40 bits: enough that guessing a tag for a chosen id is pointless. */
const TAG_LENGTH = 10

const deriveKey = (secret: string): Buffer =>
  createHmac('sha256', secret).update(VERIFICATION_HMAC_INFO).digest()

const tagFor = (secret: string, message: string): string =>
  createHmac('sha256', deriveKey(secret))
    .update(message)
    .digest('hex')
    .slice(0, TAG_LENGTH)
    .toUpperCase()

/**
 * `DON-93AF2C1B19FEDCBA-93AF2C1B19`: a donation's `publicId`, then the tag over its real id.
 */
export const computeDonationVerificationCode = (
  secret: string,
  donationId: string,
): string =>
  `DON-${derivePublicId(donationId)}-${tagFor(secret, `donation:${donationId}`)}`

// A letter is per legal entity per year; the code omits
// the entity, so verification tries each.
const annualMessage = (
  donorId: string,
  year: number,
  entityId?: null | string,
): string => `annual:${donorId}:${year}${entityId ? `:${entityId}` : ''}`

/**
 * `ANN-93AF2C1B19FEDCBA-2026-93AF2C1B19`: one donor's letter for one
 * calendar year, keyed by (donor, year, entity) since no per-year row exists.
 */
export const computeAnnualLetterVerificationCode = (
  secret: string,
  donorId: string,
  year: number,
  entityId?: null | string,
): string =>
  `ANN-${derivePublicId(donorId)}-${year}-${tagFor(secret, annualMessage(donorId, year, entityId))}`

export type ParsedVerificationCode =
  | { publicId: string; tag: string; type: 'donation' }
  | { publicId: string; tag: string; type: 'annual'; year: number }

/**
 * A code's structure only: its `publicId` and tag, or `null` when malformed.
 * Each record with that `publicId` is checked with `verifyDonationCode` or
 * `verifyAnnualLetterCode`.
 */
export const parseVerificationCode = (
  code: string,
): null | ParsedVerificationCode => {
  const trimmed = code.trim().toUpperCase()

  const donationMatch = /^DON-([0-9A-F]{16})-([0-9A-F]{10})$/.exec(trimmed)
  if (donationMatch) {
    const [, publicId, tag] = donationMatch
    return { publicId: publicId!, tag: tag!, type: 'donation' }
  }

  const annualMatch = /^ANN-([0-9A-F]{16})-([0-9]{4})-([0-9A-F]{10})$/.exec(
    trimmed,
  )
  if (annualMatch) {
    const [, publicId, yearStr, tag] = annualMatch
    const year = Number.parseInt(yearStr!, 10)
    return { publicId: publicId!, tag: tag!, type: 'annual', year }
  }

  return null
}

/**
 * Whether a donation code's tag matches a candidate's real id; `false` is a
 * forgery or a `publicId` collision with another donation.
 */
export const verifyDonationCode = (
  secret: string,
  tag: string,
  candidateDonationId: string,
): boolean => safeEqual(tag, tagFor(secret, `donation:${candidateDonationId}`))

/** The annual letter's counterpart of `verifyDonationCode`. */
export const verifyAnnualLetterCode = (
  secret: string,
  tag: string,
  candidateDonorId: string,
  year: number,
  entityId?: null | string,
): boolean =>
  safeEqual(
    tag,
    tagFor(secret, annualMessage(candidateDonorId, year, entityId)),
  )
