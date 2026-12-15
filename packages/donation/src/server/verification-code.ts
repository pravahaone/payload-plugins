import {
  generatePublicId,
  createLabelledHmac,
  getLinkSecrets,
  isSecretEqual,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

const VERIFICATION_HMAC_INFO = 'pravaha:donation-letter-verification:v1'

/** The tag's length in hex digits: 40 bits, too many to guess for an id. */
const TAG_LENGTH = 10

const tagFor = (secret: string, message: string): string =>
  createLabelledHmac(secret, VERIFICATION_HMAC_INFO, message)
    .toString('hex')
    .slice(0, TAG_LENGTH)
    .toUpperCase()

/**
 * Returns a donation's verification code, such as
 * `DON-93AF2C1B19FEDCBA-93AF2C1B19`: its `publicId`, then an HMAC tag keyed
 * from `payload.secret` over its real id, so a `publicId` collision cannot
 * verify the wrong donation. The code holds no amount and no date.
 */
export const computeDonationVerificationCode = (
  secret: string,
  donationId: string,
): string =>
  `DON-${generatePublicId(donationId)}-${tagFor(secret, `donation:${donationId}`)}`

// A letter is per legal entity per year; the code omits
// the entity, so verification tries each.
const annualMessage = (
  donorId: string,
  year: number,
  entityId?: null | string,
): string => `annual:${donorId}:${year}${entityId ? `:${entityId}` : ''}`

/**
 * Returns an annual letter's verification code, such as
 * `ANN-93AF2C1B19FEDCBA-2026-93AF2C1B19`: the donor's `publicId`, the year,
 * then the tag over the donor's real id, the year and the legal entity.
 */
export const computeAnnualLetterVerificationCode = (
  secret: string,
  donorId: string,
  year: number,
  entityId?: null | string,
): string =>
  `ANN-${generatePublicId(donorId)}-${year}-${tagFor(secret, annualMessage(donorId, year, entityId))}`

export type ParsedVerificationCode =
  | { publicId: string; tag: string; type: 'donation' }
  | { publicId: string; tag: string; type: 'annual'; year: number }

/**
 * Returns a code's parts (its `publicId`, tag and an annual code's year), or
 * `null` when it is malformed. It proves nothing: each record with that
 * `publicId` is checked with `verifyDonationCode` or `verifyAnnualLetterCode`.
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

/** Returns whether `tag` is the one any of `secrets` makes for `message`. */
const tagMatches = (
  secrets: LinkSecrets,
  tag: string,
  message: string,
): boolean =>
  getLinkSecrets(secrets).some((secret) =>
    isSecretEqual(tag, tagFor(secret, message)),
  )

/**
 * Returns whether a donation code's tag matches a candidate's real id, under
 * Payload's current secret or one it keeps from before a rotation; `false`
 * is a forgery or a `publicId` collision with another donation.
 */
export const verifyDonationCode = (
  secrets: LinkSecrets,
  tag: string,
  candidateDonationId: string,
): boolean => tagMatches(secrets, tag, `donation:${candidateDonationId}`)

/**
 * Returns whether an annual letter code's tag matches a candidate donor, the
 * year and the legal entity, as {@link verifyDonationCode} does for a donation.
 */
export const verifyAnnualLetterCode = (
  secrets: LinkSecrets,
  tag: string,
  candidateDonorId: string,
  year: number,
  entityId?: null | string,
): boolean =>
  tagMatches(secrets, tag, annualMessage(candidateDonorId, year, entityId))
