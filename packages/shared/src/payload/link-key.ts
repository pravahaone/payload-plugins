import { createHmac } from 'node:crypto'

import { safeEqual } from './tokens'

/** 128 bits, base64url: a link's key, short enough for a mail. */
const LINK_KEY_BYTES = 16

/** An HMAC of `message` under a key `label` derives from `secret`: one purpose's tag never stands for another's. */
export const labelledHmac = (
  secret: string,
  label: string,
  message: string,
): Buffer =>
  createHmac('sha256', createHmac('sha256', secret).update(label).digest())
    .update(message)
    .digest()

/**
 * The key a link carries to open one thing with no session: a
 * `labelledHmac` over `subject` (the id or code it opens), so one kind of
 * link's key never opens another and the subject alone never makes one.
 */
export const createLinkKey = (
  secret: string,
  label: string,
  subject: number | string,
): string =>
  labelledHmac(secret, label, String(subject))
    .subarray(0, LINK_KEY_BYTES)
    .toString('base64url')

/** One secret, or Payload with its current and previous secrets. */
export type LinkSecrets =
  | string
  | { encryptionKeyring: { all: readonly { legacyKey: string }[] } }

/** The secrets a link may have been signed under, the current one first. */
export const linkSecretsOf = (secrets: LinkSecrets): string[] =>
  typeof secrets === 'string'
    ? [secrets]
    : secrets.encryptionKeyring.all.map(({ legacyKey }) => legacyKey)

/**
 * Whether `key` is `createLinkKey`'s for the subject under one of `secrets`,
 * as written: a neighboring base64url spelling of the same bytes is refused.
 */
export const verifyLinkKey = (
  secrets: LinkSecrets,
  label: string,
  subject: number | string,
  key: unknown,
): boolean =>
  typeof key === 'string' &&
  linkSecretsOf(secrets).some((secret) =>
    safeEqual(key, createLinkKey(secret, label, subject)),
  )
