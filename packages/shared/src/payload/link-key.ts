import { createHmac } from 'node:crypto'

import { safeEqual } from './tokens'

/** 128 bits, base64url: a link's key, short enough for a mail. */
const LINK_KEY_BYTES = 16

/**
 * The key a link carries to open one thing with no session: an HMAC over
 * `subject` (the id or code the link opens) under a key derived from
 * `secret` (the Payload instance's) with the link's own `label`, so one
 * kind of link's key never opens another and the subject alone never
 * makes one.
 */
export const createLinkKey = (
  secret: string,
  label: string,
  subject: number | string,
): string =>
  createHmac('sha256', createHmac('sha256', secret).update(label).digest())
    .update(String(subject))
    .digest()
    .subarray(0, LINK_KEY_BYTES)
    .toString('base64url')

/**
 * Whether `key` is the one `createLinkKey` makes for the subject, compared
 * as written: base64url decoding ignores a last character's spare bits, so
 * a neighboring spelling of the same bytes is refused.
 */
export const verifyLinkKey = (
  secret: string,
  label: string,
  subject: number | string,
  key: unknown,
): boolean =>
  typeof key === 'string' &&
  safeEqual(key, createLinkKey(secret, label, subject))
