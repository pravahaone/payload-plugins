import type {
  BasePayload,
  FieldHook,
  TextareaField,
  TextField,
  Validate,
} from 'payload'
import { text, textarea } from 'payload/shared'

// Payload's `encrypt` under keys the site passes, never `PAYLOAD_SECRET`, so
// the two rotate apart. It keeps the value from whoever reads a backup or the
// database, not from whoever runs the site or can write to the database: an
// envelope is not bound to its row.

/** Below this a key is a password, not 32 random bytes; HKDF does not stretch it. */
export const SHORTEST_ENCRYPTION_KEY = 32

/** The site's keys, read on each call: the first writes, every one reads. */
export type EncryptionKeys = (payload: BasePayload) => readonly string[]

/** Whether a stored value is the envelope `encryptValue` writes. */
export const isEncrypted = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('v1:')

/**
 * Encrypts under the first key; throws without one, or with a short one,
 * rather than store plaintext. Any string is encrypted, one that looks like
 * an envelope too, so a caller cannot hand in an envelope to be opened.
 */
export const encryptValue = (
  value: string,
  payload: BasePayload,
  keys: readonly string[],
): string => {
  const [secret] = keys
  if (!secret) {
    throw new Error(
      'Cannot store an encrypted field: no encryption key is configured.',
    )
  }
  if (secret.length < SHORTEST_ENCRYPTION_KEY) {
    throw new Error(
      `Cannot store an encrypted field: the first encryption key is shorter than ${SHORTEST_ENCRYPTION_KEY} characters. Generate one with: openssl rand -base64 32`,
    )
  }
  return payload.encrypt(value, { secret })
}

/**
 * The plaintext, or `null` if no key opens it: a bad row never fails a read.
 * Anything but an envelope is `null` too, never handed to Payload's
 * unauthenticated legacy cipher.
 */
export const decryptValue = (
  value: unknown,
  payload: BasePayload,
  keys: readonly string[],
): null | string => {
  if (!isEncrypted(value)) return null
  for (const secret of keys) {
    try {
      return payload.decrypt(value, { secret })
    } catch {
      // Not this key.
    }
  }
  return null
}

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === ''

/**
 * A `text` or `textarea` field whose value is stored as Payload's `v1:`
 * envelope under the site's `keys`. The field's own `validate` (Payload's,
 * where it sets none) and hooks see plaintext: the encrypting hook runs
 * after its `beforeChange` hooks, the decrypting one before its `afterRead`
 * hooks, and since Payload validates after `beforeChange`, `validate`
 * decrypts what it is handed. Empty stays `null`, but a stored value no key
 * opens, which reads as empty, is kept by a save rather than cleared, so a
 * key put back reads it again. Since ciphertext is random, a field with
 * `index`, `unique`, `hasMany` or `localized` is refused, and the panel offers
 * no column, filter or group-by on it.
 */
export const encryptedField: {
  (field: TextField, options: { keys: EncryptionKeys }): TextField
  (field: TextareaField, options: { keys: EncryptionKeys }): TextareaField
} = <F extends TextareaField | TextField>(
  field: F,
  { keys }: { keys: EncryptionKeys },
): F => {
  const { type } = field as { type: string }
  if (type !== 'text' && type !== 'textarea') {
    throw new Error(
      `encryptedField: "${field.name}" is a ${type} field; only text and textarea are encrypted.`,
    )
  }
  for (const option of ['index', 'unique', 'hasMany', 'localized'] as const) {
    if ((field as Record<string, unknown>)[option]) {
      throw new Error(
        `encryptedField: "${field.name}" sets ${option}, which ciphertext cannot honor.`,
      )
    }
  }
  const encrypt: FieldHook = ({ req, siblingDocWithLocales, value }) => {
    const current = keys(req.payload)
    if (!isEmpty(value))
      return encryptValue(String(value), req.payload, current)
    // Payload fills an unsent field from the decrypted original, which is
    // empty for a value no key opens; the stored envelope is kept instead.
    const stored = siblingDocWithLocales?.[field.name]
    return isEncrypted(stored) &&
      decryptValue(stored, req.payload, current) === null
      ? stored
      : null
  }
  const decrypt: FieldHook = ({ req, value }) =>
    isEmpty(value) ? null : decryptValue(value, req.payload, keys(req.payload))
  const own = (field.validate ??
    (type === 'text' ? text : textarea)) as Validate
  const validate: Validate = (value, options) =>
    own(
      isEncrypted(value)
        ? decryptValue(value, options.req.payload, keys(options.req.payload))
        : value,
      options,
    )
  const disabled = field.admin?.disabled
  return {
    ...field,
    validate,
    admin: {
      ...field.admin,
      disabled:
        disabled === true
          ? true
          : {
              ...(typeof disabled === 'object' ? disabled : {}),
              column: true,
              filter: true,
              groupBy: true,
            },
    },
    hooks: {
      ...field.hooks,
      beforeChange: [...(field.hooks?.beforeChange ?? []), encrypt],
      afterRead: [decrypt, ...(field.hooks?.afterRead ?? [])],
    },
  }
}
