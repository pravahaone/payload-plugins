import { randomInt } from 'node:crypto'

import type { Payload, PayloadRequest } from 'payload'

import {
  createLinkKey,
  derivePublicId,
  labelledHmac,
  linkSecretsOf,
  safeEqual,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

import { parseTicketCode } from '../lib/ticket'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * The ticket code on a registration, on the donation
 * letter's recipe: `RSV-<publicId>-<tag>`, the tag an HMAC over
 * the real id under a key derived from `payload.secret` with this
 * module's own label. It proves this server issued it for this registration;
 * what the registration says now is read live.
 */
const TICKET_HMAC_INFO = 'pravaha:reservation-ticket:v1'

/** Hex, uppercased, 40 bits: enough that guessing a valid tag is pointless. */
const TAG_LENGTH = 10

const tagFor = (secret: string, registrationId: string): string =>
  labelledHmac(secret, TICKET_HMAC_INFO, `registration:${registrationId}`)
    .toString('hex')
    .slice(0, TAG_LENGTH)
    .toUpperCase()

/** `RSV-93AF2C1B19FEDCBA-93AF2C1B19`: one registration. `secret` is the Payload instance's. */
export const computeTicketCode = (
  secret: string,
  registrationId: number | string,
): string =>
  `RSV-${derivePublicId(String(registrationId))}-${tagFor(secret, String(registrationId))}`

/**
 * A ticket link's key (`TICKET_LINK_PARAM`) signs the code under its own
 * label, so the code alone (a QR in a camera roll) never makes one.
 */
const TICKET_LINK = 'pravaha:reservation-ticket-link:v1'

/** The key a link to this ticket carries. `secret` is the Payload instance's. */
export const ticketLinkKey = (secret: string, code: string): string =>
  createLinkKey(secret, TICKET_LINK, code)

/**
 * Whether a link's key is the one this server makes for the code, under
 * Payload's current secret or one it keeps from before a rotation.
 */
export const verifyTicketLinkKey = (
  secrets: LinkSecrets,
  code: string,
  key: string,
): boolean => verifyLinkKey(secrets, TICKET_LINK, code, key)

/**
 * A ticket's cancel key signs the code under a label of its own: the view
 * key travels on a wallet pass that is made to be shared, and opens and
 * pays, but never cancels.
 */
const TICKET_CANCEL = 'pravaha:reservation-ticket-cancel:v1'

/** The key the guest's own mail carries to cancel this ticket. `secret` is the Payload instance's. */
export const ticketCancelKey = (secret: string, code: string): string =>
  createLinkKey(secret, TICKET_CANCEL, code)

/**
 * Whether a key is the registration's cancel key, under Payload's current
 * secret or one it keeps from before a rotation.
 */
export const verifyRegistrationCancelKey = (
  secrets: LinkSecrets,
  registrationId: number | string,
  key: string,
): boolean =>
  linkSecretsOf(secrets).some((secret) =>
    verifyLinkKey(
      secret,
      TICKET_CANCEL,
      computeTicketCode(secret, registrationId),
      key,
    ),
  )

/**
 * Whether a link's key opens the registration: made over its ticket code
 * under Payload's current secret or one it keeps from before a rotation.
 */
export const verifyRegistrationLinkKey = (
  secrets: LinkSecrets,
  registrationId: number | string,
  key: string,
): boolean =>
  linkSecretsOf(secrets).some((secret) =>
    verifyLinkKey(
      secret,
      TICKET_LINK,
      computeTicketCode(secret, registrationId),
      key,
    ),
  )

/** Whether a parsed code's tag is one this server computes for a candidate registration, under any of its secrets. */
const verifyTicketCode = (
  secrets: LinkSecrets,
  tag: string,
  candidateRegistrationId: number | string,
): boolean =>
  linkSecretsOf(secrets).some((secret) =>
    safeEqual(tag, tagFor(secret, String(candidateRegistrationId))),
  )

/**
 * The registration whose real id recomputes the code's tag, among those with
 * its `publicId`, or `null`. Bypasses access; the caller decides what is seen.
 */
export const resolveTicketCode = async (
  payload: Payload,
  code: string,
  req?: PayloadRequest,
): Promise<null | Registration> => {
  const parsed = parseTicketCode(code)
  if (!parsed) return null
  const candidates = await payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 10,
    overrideAccess: true,
    pagination: false,
    req,
    where: { publicId: { equals: parsed.publicId } },
  })
  return (
    (candidates.docs as Registration[]).find((candidate) =>
      verifyTicketCode(payload, parsed.tag, candidate.id),
    ) ?? null
  )
}

/** Letters and digits not mistaken for one another, read aloud or typed. */
const CHECK_IN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CHECK_IN_CODE_LENGTH = 6

/** Generates a new six-character check-in code. */
export const randomCheckInCode = (): string =>
  Array.from(
    { length: CHECK_IN_CODE_LENGTH },
    () => CHECK_IN_CODE_ALPHABET[randomInt(CHECK_IN_CODE_ALPHABET.length)],
  ).join('')
