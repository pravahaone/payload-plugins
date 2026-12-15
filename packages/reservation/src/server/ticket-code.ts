import { randomInt } from 'node:crypto'

import type { Payload, PayloadRequest } from 'payload'

import {
  createLinkKey,
  generatePublicId,
  createLabelledHmac,
  getLinkSecrets,
  isSecretEqual,
  verifyLinkKey,
  type LinkSecrets,
} from '@pravahaone/shared/payload'

import { parseTicketCode } from '../lib/ticket'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/**
 * The label of a registration's ticket code, `RSV-<publicId>-<tag>`: the tag is
 * an HMAC over the registration's id under a key derived from `payload.secret`
 * with this label. It proves this server issued the code for this registration;
 * what the registration says now is read live.
 */
const TICKET_HMAC_INFO = 'pravaha:reservation-ticket:v1'

/** The tag's length in hex digits: 40 bits, too many to guess. */
const TAG_LENGTH = 10

const tagFor = (secret: string, registrationId: string): string =>
  createLabelledHmac(secret, TICKET_HMAC_INFO, `registration:${registrationId}`)
    .toString('hex')
    .slice(0, TAG_LENGTH)
    .toUpperCase()

/** Computes a ticket code, such as `RSV-93AF2C1B19FEDCBA-93AF2C1B19`. */
export const computeTicketCode = (
  secret: string,
  registrationId: number | string,
): string =>
  `RSV-${generatePublicId(String(registrationId))}-${tagFor(secret, String(registrationId))}`

/**
 * The label under which a ticket link's key (`TICKET_LINK_PARAM`) signs the
 * code, so the code alone (a QR code in a photo) never opens the ticket.
 */
const TICKET_LINK = 'pravaha:reservation-ticket-link:v1'

/** Computes the key a link to this ticket carries, from `payload.secret`. */
export const computeTicketLinkKey = (secret: string, code: string): string =>
  createLinkKey(secret, TICKET_LINK, code)

/**
 * Returns whether a link's key is the one this server makes for the code, under
 * Payload's current secret or one it keeps from before a rotation.
 */
export const verifyTicketLinkKey = (
  secrets: LinkSecrets,
  code: string,
  key: string,
): boolean => verifyLinkKey(secrets, TICKET_LINK, code, key)

/**
 * The label under which a ticket's cancel key signs the code: the view key is
 * on a wallet pass that may be shared, and opens and pays, but never cancels.
 */
const TICKET_CANCEL = 'pravaha:reservation-ticket-cancel:v1'

/** Computes the cancel key the guest's own email carries for this ticket. */
export const computeTicketCancelKey = (secret: string, code: string): string =>
  createLinkKey(secret, TICKET_CANCEL, code)

/** Returns whether a key is the registration's cancel key, under any secret. */
export const verifyRegistrationCancelKey = (
  secrets: LinkSecrets,
  registrationId: number | string,
  key: string,
): boolean =>
  getLinkSecrets(secrets).some((secret) =>
    verifyLinkKey(
      secret,
      TICKET_CANCEL,
      computeTicketCode(secret, registrationId),
      key,
    ),
  )

/** Returns whether a link's key opens the registration, under any secret. */
export const verifyRegistrationLinkKey = (
  secrets: LinkSecrets,
  registrationId: number | string,
  key: string,
): boolean =>
  getLinkSecrets(secrets).some((secret) =>
    verifyLinkKey(
      secret,
      TICKET_LINK,
      computeTicketCode(secret, registrationId),
      key,
    ),
  )

/** Returns whether a code's tag matches a candidate, under any secret. */
const verifyTicketCode = (
  secrets: LinkSecrets,
  tag: string,
  candidateRegistrationId: number | string,
): boolean =>
  getLinkSecrets(secrets).some((secret) =>
    isSecretEqual(tag, tagFor(secret, String(candidateRegistrationId))),
  )

/**
 * Returns the registration whose id recomputes the code's tag, among those with
 * its `publicId`, or `null`. Reads with `overrideAccess`; the caller decides
 * what is shown.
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
export const generateCheckInCode = (): string =>
  Array.from(
    { length: CHECK_IN_CODE_LENGTH },
    () => CHECK_IN_CODE_ALPHABET[randomInt(CHECK_IN_CODE_ALPHABET.length)],
  ).join('')
