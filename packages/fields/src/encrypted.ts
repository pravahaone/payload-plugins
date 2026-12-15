import type {
  BasePayload,
  CollectionSlug,
  FieldHook,
  TextareaField,
  TextField,
  Validate,
  Where,
} from 'payload'
import { text, textarea } from 'payload/shared'

/**
 * The shortest encryption key accepted: below it a key is a password, not 32
 * random bytes, and HKDF does not stretch it.
 */
export const SHORTEST_ENCRYPTION_KEY = 32

/**
 * A function that returns the app's keys, never `PAYLOAD_SECRET`, so that the
 * two rotate apart; read on each call. The first encrypts, every one
 * decrypts.
 */
export type EncryptionKeys = (payload: BasePayload) => readonly string[]

/** Returns whether a stored value is the envelope `encryptValue` writes. */
export const isEncrypted = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('v1:')

/**
 * The block a value is padded to, so that a value's length shows only
 * roughly in its ciphertext.
 */
const PADDED_TO = 16

/**
 * Encrypts a value with Payload's `encrypt` under the first key; throws
 * without one, or with a short one, rather than store plaintext. Any string
 * is encrypted, one that looks like an envelope too, so a caller cannot hand
 * in an envelope to be opened. The value is padded with NUL characters to a
 * whole block, so the envelope does not tell `1985` from `1985-03-15`.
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
      `The first encryption key is shorter than ${SHORTEST_ENCRYPTION_KEY} characters; make one with openssl rand -base64 32.`,
    )
  }
  const padding = (PADDED_TO - (value.length % PADDED_TO)) % PADDED_TO
  return payload.encrypt(value + '\0'.repeat(padding), { secret })
}

/**
 * Returns the plaintext, or null if no key decrypts it, so that a bad row
 * never fails a read. Anything but an envelope is null too, never handed to
 * Payload's unauthenticated legacy cipher.
 */
export const decryptValue = (
  value: unknown,
  payload: BasePayload,
  keys: readonly string[],
): null | string => {
  if (!isEncrypted(value)) return null
  for (const secret of keys) {
    try {
      return payload.decrypt(value, { secret }).replace(/\0+$/, '')
    } catch {
      // Not this key.
    }
  }
  return null
}

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === ''

/**
 * Returns a `text` or `textarea` field whose value is stored as Payload's
 * `v1:` envelope under the app's `keys`. This keeps the value from whoever
 * reads a backup or the database, not from whoever runs the app or can write
 * to the database: an envelope is not bound to its row.
 *
 * The field's own `validate` (Payload's, where it sets none) and hooks see
 * plaintext: the encrypting hook runs after its `beforeChange` hooks, the
 * decrypting one before its `afterRead` hooks, and since Payload validates
 * after `beforeChange`, `validate` decrypts what it is handed. Empty stays
 * null, but a stored value no key decrypts, which reads as empty, is kept by
 * a save rather than cleared, so a key put back reads it again.
 *
 * Since ciphertext is random, a field with
 * `index`, `unique`, `hasMany` or `localized` is refused, and the admin panel
 * offers no column, filter or group-by on it.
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
  const validateDecrypted: Validate = (value, options) =>
    own(
      isEncrypted(value)
        ? decryptValue(value, options.req.payload, keys(options.req.payload))
        : value,
      options,
    )
  const disabled = field.admin?.disabled
  return {
    ...field,
    // How `reencryptFields` finds the field and its keys.
    custom: { ...field.custom, encryptedField: { keys } },
    validate: validateDecrypted,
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

/**
 * Writes every value of every `encryptedField` at the top level of a
 * collection again under the first key, so an older key can then be
 * removed. A value already under the first key is left, and one no key
 * opens is left as it is and counted. Straight to the database: no hook
 * runs and no version is made. A row is written only while it still holds
 * the values read, so a change made meanwhile stands; a second run takes
 * any value still under an older key, and once a run writes nothing the
 * older key can go.
 */
// shortcut: reads each collection whole and skips versions and fields in
// named groups or arrays; page and walk them when a site needs it.
export const reencryptFields = async (
  payload: BasePayload,
): Promise<{ unopened: number; written: number }> => {
  let unopened = 0
  let written = 0
  for (const { config } of Object.values(payload.collections)) {
    const fields = config.flattenedFields
      .filter(
        (field) =>
          (field.custom as undefined | { encryptedField?: unknown })
            ?.encryptedField,
      )
      .map((field) => {
        const { keys } = (
          field.custom as { encryptedField: { keys: EncryptionKeys } }
        ).encryptedField
        const current = keys(payload)
        // The envelope names its key: `v1:<keyId>:…`.
        const firstKeyId =
          current.length > 0
            ? encryptValue('', payload, current).split(':')[1]
            : undefined
        return { current, firstKeyId, name: field.name }
      })
    if (fields.length === 0) continue
    const slug = config.slug as CollectionSlug
    const { docs } = await payload.db.find({
      collection: slug,
      limit: 0,
      pagination: false,
      select: Object.fromEntries(fields.map((field) => [field.name, true])),
    })
    for (const doc of docs as Record<string, unknown>[]) {
      const data: Record<string, string> = {}
      const unchanged: Where[] = []
      for (const { current, firstKeyId, name } of fields) {
        const value = doc[name]
        if (!isEncrypted(value) || value.split(':')[1] === firstKeyId) continue
        const plain = decryptValue(value, payload, current)
        if (plain === null) {
          unopened += 1
          continue
        }
        data[name] = encryptValue(plain, payload, current)
        unchanged.push({ [name]: { equals: value } })
      }
      if (unchanged.length === 0) continue
      const row = await payload.db.updateOne({
        collection: slug,
        data,
        options: { atomic: true },
        where: { and: [{ id: { equals: doc.id } }, ...unchanged] },
      })
      if (row) written += unchanged.length
    }
  }
  return { unopened, written }
}
