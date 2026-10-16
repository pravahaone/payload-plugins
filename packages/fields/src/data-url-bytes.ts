// What both halves of `./data-url` read from a file's bytes; it imports
// nothing, so the panel's picker takes it too.

/** The types a data-URL field can recognize by content. SVG is never one: it can carry script. */
export const DATA_URL_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export type DataURLType = (typeof DATA_URL_TYPES)[number]

const startsWith = (bytes: Uint8Array, at: number, signature: number[]) =>
  signature.every((byte, index) => bytes[at + index] === byte)

/** The type a file's first bytes say it is, if it is one the field knows. */
export const imageTypeOf = (bytes: Uint8Array): DataURLType | undefined => {
  if (startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png'
  if (startsWith(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  // `RIFF`, the chunk's four-byte size, then `WEBP`.
  if (
    startsWith(bytes, 0, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, 8, [0x57, 0x45, 0x42, 0x50])
  )
    return 'image/webp'
  return undefined
}

/** The types as an editor reads them in a refusal: `PNG, JPEG, WEBP`. */
export const typeNamesOf = (mimeTypes: readonly string[]): string =>
  mimeTypes.map((type) => type.split('/')[1]?.toUpperCase()).join(', ')
