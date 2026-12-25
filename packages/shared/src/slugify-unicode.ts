/**
 * Returns the text as a slug, as Payload's `slugify` does, with the letters
 * of every script kept: trimmed, a space to a hyphen, anything but letters,
 * marks, numbers, `_` and `-` removed, in lower case. Plain ASCII text gives
 * what Payload's gives, and a slug comes back as it is.
 */
export const slugifyUnicode = (text: string): string =>
  text
    .trim()
    .replace(/ /g, '-')
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '')
    .toLowerCase()
