import {
  getPostalRegion,
  type PostalAddressRow,
} from '@pravahaone/payload-fields/address'

import { getAddress } from './get-address'

type Phone = { isPrimary?: boolean | null; number?: null | string }

export type VCardSubject = {
  address?: null | PostalAddressRow
  name: string
  phones?: null | Phone[]
  /** The page the card links back to. */
  url: string
}

/**
 * Escapes a value as RFC 6350 §3.4 asks: a backslash, comma, semicolon or
 * line break inside a value is a delimiter unless escaped; a line break of
 * any kind is written `\n`.
 */
const escapeValue = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\r\n|\r|\n/g, '\\n')

/**
 * Folds a line as RFC 6350 §3.2 asks: a content line is at most 75 octets,
 * and a longer one continues on lines that start with a space. Measured in
 * UTF-8 bytes and folded on code points, so a multi-byte character is never
 * split.
 */
const foldLine = (line: string): string => {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line

  const chunks: string[] = []
  let current = ''
  let currentBytes = 0

  for (const char of Array.from(line)) {
    const charBytes = encoder.encode(char).length
    if (currentBytes + charBytes > 73 && current.length > 0) {
      chunks.push(current)
      current = ''
      currentBytes = 0
    }
    current += char
    currentBytes += charBytes
  }
  if (current) chunks.push(current)

  return chunks.join('\r\n ')
}

/**
 * Returns a location as a vCard 3.0, the version every phone's contacts app
 * imports: an organization card (blank `N`, the name in `FN` and `ORG`),
 * one `TEL` per number with `PREF` on the primary, one work `ADR` when the
 * address has any part, and the page URL. Phone numbers are stored in
 * E.164 by the phone field's own hook, so they are written as they are.
 */
export const buildVCard = ({
  address,
  name,
  phones,
  url,
}: VCardSubject): string => {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0']

  lines.push('N:;;;;')
  lines.push(`FN:${escapeValue(name)}`)
  lines.push(`ORG:${escapeValue(name)}`)

  for (const phone of phones ?? []) {
    if (!phone.number) continue
    const type = phone.isPrimary ? 'WORK,VOICE,PREF' : 'WORK,VOICE'
    lines.push(`TEL;TYPE=${type}:${escapeValue(phone.number)}`)
  }

  const written = getAddress({ address })
  if (written) {
    // ADR's seven components, in the order the format fixes: post office
    // box, extended address, street, locality, region, postal code, country.
    const adr = [
      '',
      written.extendedAddress || '',
      written.streetAddress || '',
      written.locality || '',
      getPostalRegion(written) || '',
      written.postalCode || '',
      written.country || '',
    ]
      .map(escapeValue)
      .join(';')
    lines.push(`ADR;TYPE=WORK:${adr}`)
  }

  lines.push(`URL:${url}`)
  lines.push('END:VCARD')

  return lines.map(foldLine).join('\r\n') + '\r\n'
}

/**
 * Returns a vCard's `Content-Disposition` filename from a name, kept to ASCII
 * letters, digits, space, dash and underscore, which need no quoting or
 * encoding; `location.vcf` when nothing of the name survives.
 */
export const buildVCardFilename = (name: string): string =>
  `${name.replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'location'}.vcf`
