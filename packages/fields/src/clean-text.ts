import type { FieldHook } from 'payload'

/**
 * Returns a part of a name or an address as it is stored: a control
 * character (a line break, a tab, a NUL) becomes a space, a character that
 * turns the direction of the text around is removed, the ends are trimmed,
 * and the text is put in Unicode's composed form (NFC), so an accented
 * letter is stored as one character however it was typed.
 */
export const cleanText: FieldHook = ({ value }) =>
  typeof value === 'string'
    ? value
        .replace(/\p{Cc}/gu, ' ')
        // The embeddings and overrides, then the isolates. Removed before
        // composing, so an accent split from its letter by one still joins it.
        .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
        .trim()
        .normalize('NFC')
    : value
