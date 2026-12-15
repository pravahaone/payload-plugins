import { createHmac } from 'node:crypto'

import { isSecretEqual } from './tokens'

/** 128 bits, base64url: a link's key, short enough for a mail. */
const LINK_KEY_BYTES = 16

/** Returns an HMAC of `message` under a key from `secret` and `label`. */
export const createLabelledHmac = (
  secret: string,
  label: string,
  message: string,
): Buffer =>
  createHmac('sha256', createHmac('sha256', secret).update(label).digest())
    .update(message)
    .digest()

/**
 * Returns the key a link carries to open one thing with no session: a
 * `createLabelledHmac` over `subject` (the id or code it opens), so one
 * kind of link's key never opens another and the subject alone makes none.
 */
export const createLinkKey = (
  secret: string,
  label: string,
  subject: number | string,
): string =>
  createLabelledHmac(secret, label, String(subject))
    .subarray(0, LINK_KEY_BYTES)
    .toString('base64url')

/** One secret, or Payload with its current and previous secrets. */
export type LinkSecrets =
  | string
  | { encryptionKeyring: { all: readonly { legacyKey: string }[] } }

/** Returns the secrets a link may have been signed under, the current first. */
export const getLinkSecrets = (secrets: LinkSecrets): string[] =>
  typeof secrets === 'string'
    ? [secrets]
    : secrets.encryptionKeyring.all.map(({ legacyKey }) => legacyKey)

/**
 * Returns whether `key` is `createLinkKey`'s for the subject under one of
 * `secrets`, as written: another spelling of the same bytes is refused.
 */
export const verifyLinkKey = (
  secrets: LinkSecrets,
  label: string,
  subject: number | string,
  key: unknown,
): boolean =>
  typeof key === 'string' &&
  getLinkSecrets(secrets).some((secret) =>
    isSecretEqual(key, createLinkKey(secret, label, subject)),
  )
