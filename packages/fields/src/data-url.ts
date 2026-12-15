import {
  ValidationError,
  type FieldHook,
  type PayloadRequest,
  type TextField,
} from 'payload'
import { text } from 'payload/shared'

import {
  DATA_URL_TYPES,
  detectImageType,
  formatTypeNames,
  type DataURLType,
} from './data-url-bytes'

export { DATA_URL_TYPES, type DataURLType } from './data-url-bytes'

/**
 * The default `maxBytes`, decoded: stored encrypted, a file takes about 2.7
 * times this.
 */
export const DEFAULT_DATA_URL_MAX_BYTES = 128 * 1024

/**
 * A function that processes an accepted file the app's own way, such as
 * stripping its metadata or resizing it; its result is checked again.
 */
export type NormalizeDataURL = (
  bytes: Uint8Array,
  mimeType: DataURLType,
) => Promise<{ bytes: Uint8Array; mimeType: string }>

type DataURLOptions = {
  label?: TextField['label']
  maxBytes?: number
  mimeTypes?: readonly DataURLType[]
  name: string
  normalize?: NormalizeDataURL
  required?: boolean
}

/** Why the field refuses a value, as a key of its admin panel strings. */
type Refusal = 'dataURLInvalid' | 'dataURLTooLarge' | 'dataURLTypeRefused'

const SHAPE = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/

const encode = (bytes: Uint8Array, mimeType: string) =>
  `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`

type Checked = { bytes: Buffer; mimeType: DataURLType } | { refusal: Refusal }

/**
 * Returns the value's file, or why the field refuses it, checking the shape,
 * canonical base64, the size, then the type by content.
 */
const check = (
  value: unknown,
  mimeTypes: readonly string[],
  maxBytes: number,
): Checked => {
  const match = typeof value === 'string' ? SHAPE.exec(value) : null
  if (!match) return { refusal: 'dataURLInvalid' }
  const [, declared, base64] = match as unknown as [string, string, string]
  // Sized from the text before it is decoded, so an oversized value costs
  // nothing.
  if (
    (base64.length / 4) * 3 - (base64.match(/=+$/)?.[0].length ?? 0) >
    maxBytes
  )
    return { refusal: 'dataURLTooLarge' }
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.toString('base64') !== base64) return { refusal: 'dataURLInvalid' }
  const mimeType = detectImageType(bytes)
  if (!mimeTypes.includes(declared) || mimeType !== declared)
    return { refusal: 'dataURLTypeRefused' }
  return { bytes, mimeType }
}

/**
 * Returns a stored data URL's file, for a server reading it; undefined for
 * anything that is not a data URL of a type the field recognizes.
 */
export const decodeDataURL = (
  value: unknown,
): undefined | { bytes: Buffer; mimeType: DataURLType } => {
  const checked = check(value, DATA_URL_TYPES, Number.POSITIVE_INFINITY)
  return 'refusal' in checked ? undefined : checked
}

/**
 * Returns a `text` field that keeps one small file as a data URL,
 * `data:<type>;base64,<bytes>`. Every write is checked on the server, by
 * `validate` and again before it is stored (a Local API write may skip
 * `validate`): the shape, canonical base64, the decoded size against
 * `maxBytes`, and the type read from the file's first bytes, which must
 * match the declared one and be among `mimeTypes`. A new file then goes
 * through the app's `normalize`, and its result through the same checks.
 * A value the save did not change is not checked again, so a narrower
 * `mimeTypes` or `maxBytes` holds new files only. A refusal is worded in the
 * admin panel's language. The admin panel shows a file picker with a preview
 * (`DataURLInput`).
 */
export const dataURLField = ({
  label,
  maxBytes = DEFAULT_DATA_URL_MAX_BYTES,
  mimeTypes = DATA_URL_TYPES,
  name,
  normalize,
  required,
}: DataURLOptions): TextField => {
  const unknown = mimeTypes.filter(
    (type) => !(DATA_URL_TYPES as readonly string[]).includes(type),
  )
  if (unknown.length > 0) {
    throw new Error(
      `dataURLField: "${name}" cannot recognize ${unknown.join(', ')} by content; use ${DATA_URL_TYPES.join(', ')}.`,
    )
  }
  const worded = (refusal: Refusal, req: Pick<PayloadRequest, 't'>) =>
    req.t(`payload-fields:${refusal}` as never, {
      size: Math.floor(maxBytes / 1024),
      types: formatTypeNames(mimeTypes),
    })
  const createFieldError = (
    refusal: Refusal,
    { collection, path, req }: Parameters<FieldHook>[0],
  ) =>
    new ValidationError({
      collection: collection?.slug,
      errors: [{ message: worded(refusal, req), path: path.join('.') }],
      req,
    })
  const normalizeDataURL: FieldHook = async (args) => {
    const { previousValue, value } = args
    if (value === null || value === undefined || value === '') return null
    // A file already stored was checked and normalized when it was saved.
    if (value === previousValue) return value
    const checked = check(value, mimeTypes, maxBytes)
    if ('refusal' in checked) throw createFieldError(checked.refusal, args)
    if (!normalize) return value
    const normalized = await normalize(checked.bytes, checked.mimeType)
    const result = encode(normalized.bytes, normalized.mimeType)
    const again = check(result, mimeTypes, maxBytes)
    if ('refusal' in again) throw createFieldError(again.refusal, args)
    return result
  }
  return {
    name,
    type: 'text',
    label,
    required,
    admin: {
      components: {
        Field: {
          clientProps: { maxBytes, mimeTypes },
          path: '@pravahaone/payload-fields/data-url/client#DataURLInput',
        },
      },
    },
    // Payload's own check for an empty value, which a custom `validate`
    // replaces.
    validate: (value, options) => {
      if (!value) return text(value, options)
      if (value === options.previousValue) return true
      const checked = check(value, mimeTypes, maxBytes)
      return 'refusal' in checked ? worded(checked.refusal, options.req) : true
    },
    hooks: { beforeChange: [normalizeDataURL] },
  }
}
