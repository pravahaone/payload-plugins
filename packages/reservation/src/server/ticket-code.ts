import { createHmac, randomInt } from 'node:crypto'

import type { Payload, PayloadRequest } from 'payload'

import {
  createLinkKey,
  derivePublicId,
  safeEqual,
  verifyLinkKey,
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

const deriveKey = (secret: string): Buffer =>
  createHmac('sha256', secret).update(TICKET_HMAC_INFO).digest()

const tagFor = (secret: string, registrationId: string): string =>
  createHmac('sha256', deriveKey(secret))
    .update(`registration:${registrationId}`)
    .digest('hex')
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

/** Whether a link's key is the one this server makes for the code. */
export const verifyTicketLinkKey = (
  secret: string,
  code: string,
  key: string,
): boolean => verifyLinkKey(secret, TICKET_LINK, code, key)

/** Whether a parsed code's tag is the one this server computes for a candidate registration. */
const verifyTicketCode = (
  secret: string,
  tag: string,
  candidateRegistrationId: number | string,
): boolean => safeEqual(tag, tagFor(secret, String(candidateRegistrationId)))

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
      verifyTicketCode(payload.secret, parsed.tag, candidate.id),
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
